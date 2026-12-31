// El resumen del intento, el paso antes de enviar. Una tabla con cada pregunta y su estado. Cada renglón regresa a su
// pregunta. Enviar pide confirmación en SubmitDialog, que pone quien lo usa
import { Flag } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { assessmentText } from '@/i18n/lanes/assessment';
import { Button } from '@/ui/components/button';
import { cn } from '@/ui/cn';
import type { AttemptQuestion } from './QuestionNavigator';

const text = assessmentText.summary;

export function AttemptSummary({
  items,
  sending,
  headingRef,
  notice,
  onSelect,
  onBack,
  onSubmit,
}: {
  items: readonly AttemptQuestion[];
  sending: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  /** El aviso de un envío que falló, junto al botón de enviar */
  notice?: ReactNode;
  onSelect: (index: number) => void;
  onBack: () => void;
  /** Pide enviar. Todavía no envía */
  onSubmit: () => void;
}) {
  const missing = items.filter((item) => !item.answered).length;
  return (
    <section aria-labelledby="resumen-del-intento" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2
          id="resumen-del-intento"
          ref={headingRef}
          tabIndex={-1}
          className="m-0 scroll-mt-32 text-3xl font-extrabold tracking-tight text-heading outline-none"
        >
          {text.title}
        </h2>
        <p className="m-0 text-base text-fg-muted">
          {missing === 0 ? text.allAnswered : text.missing(missing)}
        </p>
      </div>
      <table
        aria-label={text.tableLabel}
        className="w-full table-fixed border-collapse text-left text-base"
      >
        <thead className="text-sm text-fg-muted">
          <tr className="border-b border-line-strong">
            <th scope="col" className="py-2 pr-3 font-semibold">
              {text.question}
            </th>
            <th scope="col" className="w-32 py-2 font-semibold sm:w-40">
              {text.state}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={item.id} className="border-b border-line">
              <th scope="row" className="p-0 pr-3 font-normal">
                <button
                  type="button"
                  className="press flex min-h-touch w-full min-w-0 items-center gap-3 rounded-sm text-left hover:bg-muted"
                  onClick={() => {
                    onSelect(index);
                  }}
                >
                  <span className="w-7 shrink-0 text-right font-bold text-heading tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate underline decoration-line-strong underline-offset-4">
                    {item.prompt}
                  </span>
                  {item.flagged ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-warning">
                      <Flag aria-hidden className="size-3.5 fill-current" />
                      <span className="max-sm:sr-only">{text.flagged}</span>
                    </span>
                  ) : null}
                </button>
              </th>
              <td
                className={cn(
                  'text-sm',
                  item.answered ? 'text-fg-muted' : 'font-semibold text-warning',
                )}
              >
                {item.answered
                  ? assessmentText.question.answered
                  : assessmentText.question.unanswered}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {notice}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="secondary" disabled={sending} onClick={onBack}>
          {text.back}
        </Button>
        {/* Mientras envía no se apaga con disabled, para que el foco no se pierda si el envío falla */}
        <Button
          type="button"
          aria-disabled={sending}
          aria-busy={sending}
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (!sending) onSubmit();
          }}
        >
          {sending ? text.submitting : text.submit}
        </Button>
      </div>
    </section>
  );
}
