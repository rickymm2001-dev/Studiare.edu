// Resultado de un intento del simulador, con la misma forma que el de un cuestionario. A la izquierda los aciertos de
// ESTE intento, una tira para ir a cada pregunta, las fallas vueltas tarjetas y el desglose por clase. A la derecha la
// revisión plegable, donde lo que no salió bien llega abierto. Todo viene del servidor después de enviar. Nada de
// calificación estimada ni de pronóstico. El estado se dice con texto y con ícono, nunca solo con color
import { Check, CircleHelp, Minus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ExamResult, ExamReviewItem } from '@/data/catalog/partialExam';
import { lessonBreakdown, percentOf } from '@/engines/partialExam';
import { examLaneText } from '@/i18n/lanes/exam';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { cn } from '@/ui/cn';
import { ProgressBar } from '@/ui/components/progress-bar';
import { optionLetter } from '@/features/quiz/quizAnswers';
import { ExamMistakeCards, type ExamMistakeCardsProps } from './ExamMistakeCards';

const text = examLaneText.result;

const STATUS = {
  correct: {
    label: text.statusCorrect,
    variant: 'success',
    icon: Check,
    chip: 'bg-success-soft text-success',
  },
  incorrect: {
    label: text.statusIncorrect,
    variant: 'danger',
    icon: X,
    chip: 'bg-danger-soft text-danger',
  },
  unanswered: {
    label: text.statusUnanswered,
    variant: 'warning',
    icon: Minus,
    chip: 'bg-muted text-warning',
  },
  open: {
    label: text.statusOpen,
    variant: 'info',
    icon: CircleHelp,
    chip: 'bg-muted text-fg-muted',
  },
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

const itemId = (questionId: string) => `simulador-pregunta-${questionId}`;

/** Abre la pregunta de la revisión y la trae a la vista */
function reveal(questionId: string) {
  const details = document.getElementById(itemId(questionId))?.querySelector('details');
  if (!details) return;
  details.open = true;
  const summary = details.querySelector('summary');
  if (!summary) return;
  summary.focus({ preventScroll: true });
  // jsdom no la trae
  if (typeof summary.scrollIntoView === 'function') summary.scrollIntoView({ block: 'start' });
}

function ReviewItem({
  item,
  number,
  lesson,
}: {
  item: ExamReviewItem;
  number: number;
  lesson: string | undefined;
}) {
  const status = STATUS[item.status];
  const Icon = status.icon;
  const yours = describe(item, item.answer);
  return (
    <li id={itemId(item.questionId)} className="border-t border-line">
      <Disclosure
        // El estado no se encoge cuando el enunciado es largo. El número nace donde el título de la tarjeta, lo de
        // adentro donde el enunciado, y el foco va por dentro porque la tarjeta recorta sus orillas
        className="rounded-none border-0 [&_summary]:scroll-mt-24 [&_summary_.truncate]:shrink-0 [&>summary]:rounded-none [&>summary]:px-5 [&>summary]:-outline-offset-2"
        bodyClassName="border-t-0 pt-0 pr-5 pb-5 pl-13"
        defaultOpen={item.status !== 'correct'}
        title={
          <span className="flex items-start gap-2 py-1.5 text-lg">
            <span className="w-6 shrink-0 font-bold text-fg-muted tabular-nums">
              <span className="sr-only">{text.questionNumber(number)}. </span>
              <span aria-hidden>{number}</span>
            </span>
            <span className="min-w-0 text-pretty break-words text-heading">{item.prompt}</span>
          </span>
        }
        summary={
          <span className="inline-flex items-center gap-3">
            {/* En teléfono y en las dos columnas angostas la clase le quita lugar al enunciado, y sale al abrir */}
            {lesson ? (
              <span className="max-w-40 truncate max-sm:hidden lg:max-xl:hidden">{lesson}</span>
            ) : null}
            <Badge variant={status.variant} className="max-sm:ml-8">
              <Icon aria-hidden className="size-3.5" />
              {status.label}
            </Badge>
          </span>
        }
      >
        {lesson ? (
          <p className="m-0 text-sm text-fg-muted sm:max-lg:hidden xl:hidden">{lesson}</p>
        ) : null}
        <dl className="m-0 grid gap-x-8 gap-y-4 text-base sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-fg-muted">{text.yourAnswer}</dt>
            <dd className="m-0 break-words">{yours === '' ? text.noAnswer : yours}</dd>
          </div>
          {item.correct !== null && item.status !== 'correct' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">
                {item.correct.length === 1 ? text.correctAnswer : text.correctAnswers}
              </dt>
              <dd className="m-0 break-words">{describe(item, item.correct)}</dd>
            </div>
          ) : null}
          {item.explanation !== '' ? (
            <div className="sm:col-span-2">
              <dt className="text-sm font-semibold text-fg-muted">{text.explanation}</dt>
              <dd className="m-0 max-w-[70ch] whitespace-pre-line">{item.explanation}</dd>
            </div>
          ) : null}
        </dl>
      </Disclosure>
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
  const lessons = new Map(result.byLesson.map((lesson) => [lesson.lessonId, lesson.title]));
  return (
    <div className="mx-auto grid w-full max-w-[71.25rem] items-start gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card aria-labelledby="simulador-resultado" className="flex flex-col gap-4">
          <h2
            id="simulador-resultado"
            ref={heading}
            tabIndex={-1}
            className="m-0 scroll-mt-32 text-lg font-bold text-heading outline-none"
          >
            {text.title}
          </h2>
          {result.status === 'expired' ? (
            <p role="status" className="m-0 text-sm font-semibold text-warning">
              {text.expiredNotice}
            </p>
          ) : null}
          {percent === null ? (
            <p className="m-0 text-base text-fg-muted">{text.noGraded}</p>
          ) : (
            <p className="m-0 text-lg text-fg-muted">
              <span className="text-6xl font-extrabold text-heading tabular-nums">
                {result.correctCount}
              </span>{' '}
              {text.scoreRest(result.gradedCount)}
            </p>
          )}
          <ol aria-label={text.stripLabel} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {result.review.map((item, index) => {
              const status = STATUS[item.status];
              const Icon = status.icon;
              return (
                <li key={item.questionId}>
                  <button
                    type="button"
                    aria-label={text.stripItem(index + 1, status.label)}
                    className={cn(
                      'press flex size-11 items-center justify-center gap-0.5 rounded-sm text-xs font-bold tabular-nums',
                      status.chip,
                    )}
                    onClick={() => {
                      reveal(item.questionId);
                    }}
                  >
                    <span aria-hidden>{index + 1}</span>
                    <Icon aria-hidden className="size-3.5 shrink-0" />
                  </button>
                </li>
              );
            })}
          </ol>
          {percent === null ? null : (
            <p className="m-0 text-sm text-fg-muted">{text.percent(percent)}</p>
          )}
          <Button onClick={onAgain}>{text.again}</Button>
        </Card>
        <ExamMistakeCards
          result={result}
          block={block}
          {...(toolsOptions ? { toolsOptions } : {})}
        />
        {rows.length > 0 ? (
          <Card aria-labelledby="simulador-por-clase" className="flex flex-col gap-3">
            <h2 id="simulador-por-clase" className="m-0 text-lg font-bold text-heading">
              {text.byLessonTitle}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {rows.map((row) => (
                <li key={row.lessonId} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 text-base font-semibold break-words text-fg">
                      {row.title}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-fg-muted">
                      {text.byLessonRow(row.correct, row.graded)}
                    </span>
                  </div>
                  <ProgressBar
                    value={row.correct}
                    max={Math.max(1, row.graded)}
                    label={text.byLessonBar(row.title)}
                    className="h-1.5"
                  />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
      <Card aria-labelledby="simulador-revision" className="min-w-0 overflow-hidden px-0 pt-5 pb-0">
        <h2 id="simulador-revision" className="m-0 px-5 pb-3 text-xl font-bold text-heading">
          {text.reviewTitle}
        </h2>
        <ol className="m-0 flex list-none flex-col p-0">
          {result.review.map((item, index) => (
            <ReviewItem
              key={item.questionId}
              item={item}
              number={index + 1}
              lesson={lessons.get(item.lessonId)}
            />
          ))}
        </ol>
      </Card>
    </div>
  );
}
