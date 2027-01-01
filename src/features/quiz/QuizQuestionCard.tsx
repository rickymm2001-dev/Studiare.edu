// Una pregunta por contestar. Un fieldset con su enunciado como leyenda. Una correcta y verdadero o falso van
// con radios, varias correctas con casillas y completar con un campo de texto. QuestionFields es la pregunta sola, para el
// intento paginado, y QuizQuestionCard la misma dentro de una tarjeta con su número, como la usa el simulador
import type { ReactNode } from 'react';
import type { QuizAnswer, QuizQuestion } from '@/data/catalog/quizzes';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { QuizOption } from './QuizOption';
import { optionLetter, toggleOption } from './quizAnswers';

const text = contentLaneText.quiz;

function kindHint(kind: QuizQuestion['kind']): string {
  switch (kind) {
    case 'single':
      return text.kindSingle;
    case 'multiple':
      return text.kindMultiple;
    case 'true_false':
      return text.kindTrueFalse;
    default:
      return text.kindFill;
  }
}

interface QuestionFieldsProps {
  question: QuizQuestion;
  value: QuizAnswer | undefined;
  disabled: boolean;
  onChange: (value: QuizAnswer) => void;
  /** Con él, una pregunta de una sola respuesta deja quitar lo elegido, que un radio no permite por sí solo */
  onClear?: () => void;
  /** Lo que va arriba del enunciado en lugar de la instrucción */
  meta?: ReactNode;
}

export function QuestionFields({
  question,
  value,
  disabled,
  onChange,
  onClear,
  meta,
}: QuestionFieldsProps) {
  const name = `pregunta-${question.id}`;
  const canClear =
    onClear !== undefined && (question.kind === 'single' || question.kind === 'true_false');
  const chosen = typeof value === 'string' && value !== '';
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0" disabled={disabled}>
      <legend className="mb-3 flex w-full flex-col gap-2 p-0">
        {meta}
        <span className="max-w-[70ch] text-2xl font-semibold text-pretty break-words text-heading">
          {question.prompt}
        </span>
        {meta ? null : <span className="text-sm text-fg-muted">{kindHint(question.kind)}</span>}
      </legend>
      {question.kind === 'fill_blank' ? (
        <TextField
          label={text.fillLabel}
          value={typeof value === 'string' ? value : ''}
          maxLength={500}
          autoComplete="off"
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {question.options.map((option, index) => (
            <QuizOption
              key={option.id}
              type={question.kind === 'multiple' ? 'checkbox' : 'radio'}
              name={name}
              letter={optionLetter(index)}
              text={option.text}
              disabled={disabled}
              checked={
                question.kind === 'multiple'
                  ? Array.isArray(value) && value.includes(option.id)
                  : value === option.id
              }
              onChange={() => {
                onChange(
                  question.kind === 'multiple'
                    ? toggleOption(question, value, option.id)
                    : option.id,
                );
              }}
            />
          ))}
        </ul>
      )}
      {canClear ? (
        // Su lugar está apartado desde antes, para que Siguiente página no baje al responder
        <div className="min-h-touch">
          {chosen ? (
            <Button
              type="button"
              variant="link"
              className="px-1"
              onClick={(event) => {
                // El botón se va al quitar la elección. El foco pasa a la primera opción para no perderse
                event.currentTarget.closest('fieldset')?.querySelector('input')?.focus();
                onClear();
              }}
            >
              {assessmentText.question.clearChoice}
            </Button>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}

export function QuizQuestionCard({
  question,
  number,
  total,
  value,
  disabled,
  onChange,
}: {
  question: QuizQuestion;
  number: number;
  total: number;
  value: QuizAnswer | undefined;
  disabled: boolean;
  onChange: (value: QuizAnswer) => void;
}) {
  return (
    <li>
      <Card lift={false}>
        <QuestionFields
          question={question}
          value={value}
          disabled={disabled}
          onChange={onChange}
          meta={
            <span className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              <span>{text.questionOf(number, total)}</span>
              <span aria-hidden>·</span>
              <span>{kindHint(question.kind)}</span>
              {!question.graded ? <Badge variant="info">{text.openNotice}</Badge> : null}
            </span>
          }
        />
      </Card>
    </li>
  );
}
