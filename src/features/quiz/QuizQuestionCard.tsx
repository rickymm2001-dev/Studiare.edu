// Una pregunta por contestar. Un fieldset con su enunciado como leyenda. Una correcta y verdadero o falso van
// con radios, varias correctas con casillas y completar con un campo de texto
import type { QuizAnswer, QuizQuestion } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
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
  const name = `pregunta-${question.id}`;
  return (
    <li>
      <Card lift={false}>
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0" disabled={disabled}>
          <legend className="mb-1 flex w-full flex-col gap-2 p-0">
            <span className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              <span>{text.questionOf(number, total)}</span>
              <span aria-hidden>·</span>
              <span>{kindHint(question.kind)}</span>
              {!question.graded ? <Badge variant="info">{text.openNotice}</Badge> : null}
            </span>
            <span className="text-lg font-semibold leading-snug text-heading">
              {question.prompt}
            </span>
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
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {question.options.map((option, index) => (
                <QuizOption
                  key={option.id}
                  type={question.kind === 'multiple' ? 'checkbox' : 'radio'}
                  name={name}
                  letter={optionLetter(index)}
                  text={option.text}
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
        </fieldset>
      </Card>
    </li>
  );
}
