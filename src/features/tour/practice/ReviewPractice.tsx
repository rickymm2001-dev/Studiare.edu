// Las prácticas del capítulo de Repasar. No escriben eventos de repaso ni tocan ningún mazo, así que no cuentan
import { useRef, useState } from 'react';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER } from '@/i18n/reviewStudy';
import { tourTexts } from '@/i18n/tour';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { fieldControl } from '@/ui/components/field';
import { RATING_TONE } from '../../review/session/ratingTone';
import { PracticeArea } from './PracticeArea';

const text = tourTexts.chapters.practice;
const SHEET = 'flex flex-col gap-1 rounded-md bg-surface px-3 py-4 text-center break-words';

export function AnswerPractice() {
  const [revealed, setRevealed] = useState(false);
  const [rating, setRating] = useState('');
  const answer = useRef<HTMLDivElement>(null);
  return (
    <PracticeArea status={rating === '' ? '' : text.rated(rating)}>
      <div ref={answer} tabIndex={-1} className={cn(SHEET, 'outline-none')}>
        <p className="font-semibold">{text.question}</p>
        {revealed ? <p className="text-lg font-bold text-heading">{text.answer}</p> : null}
      </div>
      {revealed ? (
        <div role="group" aria-label={t.review.rateQuestion} className="grid grid-cols-4 gap-1.5">
          {RATING_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              className={cn(
                'press min-h-touch rounded-md px-1 text-sm font-bold hover:brightness-110',
                RATING_TONE[id].solid,
              )}
              onClick={() => {
                setRating(t.review.ratings[id]);
              }}
            >
              {t.review.ratings[id]}
            </button>
          ))}
        </div>
      ) : (
        <Button
          type="button"
          variant="light"
          onClick={() => {
            setRevealed(true);
            // El botón se va, así que el foco pasa a la tarjeta
            answer.current?.focus();
          }}
        >
          {text.reveal}
        </Button>
      )}
    </PracticeArea>
  );
}

export function FixPractice() {
  const [answer, setAnswer] = useState<string>(text.answer);
  const [editing, setEditing] = useState(false);
  const [suspended, setSuspended] = useState<boolean | null>(null);
  return (
    <PracticeArea status={suspended === null ? '' : suspended ? text.suspended : text.restored}>
      <div className={SHEET}>
        <p className="font-semibold">{text.question}</p>
        {editing ? (
          <input
            type="text"
            aria-label={text.answerField}
            maxLength={80}
            value={answer}
            className={cn(fieldControl, 'min-h-touch w-full')}
            onChange={(event) => {
              setAnswer(event.target.value);
            }}
          />
        ) : (
          <p className={cn('text-lg font-bold text-heading', suspended && 'opacity-60')}>
            {answer}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="light"
          onClick={() => {
            setEditing(!editing);
          }}
        >
          {editing ? text.doneEditing : text.edit}
        </Button>
        <Button
          type="button"
          variant="light"
          onClick={() => {
            setSuspended(suspended !== true);
          }}
        >
          {suspended ? text.undo : text.suspend}
        </Button>
      </div>
    </PracticeArea>
  );
}
