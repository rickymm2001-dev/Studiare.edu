// Los datos de la pregunta, a la izquierda del enunciado y arriba en el teléfono. Su número, si ya está respondida,
// cuánto puntúa y la marca para volver a ella. El número es el título de la página y recibe el foco al cambiar de pregunta
import { Flag } from 'lucide-react';
import type { Ref } from 'react';
import { assessmentText } from '@/i18n/lanes/assessment';
import { Button } from '@/ui/components/button';
import { cn } from '@/ui/cn';

const text = assessmentText.question;

export function QuestionInfoBox({
  number,
  total,
  answered,
  graded,
  flagged,
  disabled = false,
  headingRef,
  onToggleFlag,
}: {
  number: number;
  total: number;
  answered: boolean;
  /** false en una pregunta que no cuenta para la calificación */
  graded: boolean;
  flagged: boolean;
  disabled?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  onToggleFlag: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted md:flex-col md:items-start md:gap-y-2">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="m-0 scroll-mt-32 text-3xl font-extrabold tracking-tight text-heading outline-none"
      >
        {text.title(number)}{' '}
        <span className="text-base font-medium tracking-normal text-fg-muted">
          {text.ofTotal(total)}
        </span>
      </h2>
      <p className={cn('m-0', answered && 'font-semibold text-fg')}>
        {answered ? text.answered : text.unanswered}
      </p>
      <p className="m-0">{graded ? text.points : text.ungraded}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        className="-ml-3 min-h-touch px-3 text-primary-ink max-md:ml-auto max-md:-mr-3 [&_svg]:size-4"
        onClick={onToggleFlag}
      >
        <Flag aria-hidden className={cn(flagged && 'fill-current text-warning')} />
        {flagged ? text.unflag : text.flag}
      </Button>
    </div>
  );
}
