// La navegación del intento. Un cuadro por pregunta, que lleva a ella. La respondida lleva la franja de abajo llena, la
// marcada una bandera en la esquina y la de la página actual el borde grueso, así el estado no depende solo del color.
// Debajo, las cuentas, que también dicen qué significa cada seña
import { Flag } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { assessmentText } from '@/i18n/lanes/assessment';
import { cn } from '@/ui/cn';

const text = assessmentText.navigation;

export interface AttemptQuestion {
  id: string;
  /** El enunciado, para reconocerla en el resumen */
  prompt: string;
  answered: boolean;
  flagged: boolean;
}

export function QuestionNavigator({
  items,
  current,
  title = text.title,
  titleHidden = false,
  onSelect,
  children,
}: {
  items: readonly AttemptQuestion[];
  /** La pregunta en pantalla. null en el resumen */
  current: number | null;
  title?: string;
  /** El título solo para el lector de pantalla, cuando el cajón ya lo dice */
  titleHidden?: boolean;
  onSelect: (index: number) => void;
  /** Lo que va al pie, como Terminar intento */
  children?: ReactNode;
}) {
  const id = useId();
  const answered = items.filter((item) => item.answered).length;
  const flagged = items.filter((item) => item.flagged).length;
  return (
    <nav aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className={titleHidden ? 'sr-only' : 'm-0 text-lg font-bold text-heading'}>
        {title}
      </h2>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2 p-0">
        {items.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={index === current ? 'page' : undefined}
              aria-label={text.item(index + 1, item.answered, item.flagged)}
              onClick={() => {
                onSelect(index);
              }}
              className={cn(
                'press relative flex h-12 w-full flex-col overflow-hidden rounded-sm border bg-surface text-base font-semibold text-fg tabular-nums hover:bg-muted',
                index === current
                  ? 'border-heading font-extrabold ring-1 ring-heading ring-inset'
                  : 'border-line-strong',
              )}
            >
              <span className="flex flex-1 items-center justify-center">{index + 1}</span>
              <span
                aria-hidden
                className={cn('h-3.5 w-full shrink-0', item.answered && 'bg-indicator')}
              />
              {item.flagged ? (
                <Flag
                  aria-hidden
                  className="absolute top-1 right-1 size-3 fill-current text-warning"
                />
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-fg-muted">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-3.5 rounded-[2px] bg-indicator" />
          {text.answeredCount(answered)}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-3.5 rounded-[2px] border border-line-strong" />
          {text.unansweredCount(items.length - answered)}
        </li>
        {flagged > 0 ? (
          <li className="flex items-center gap-1.5">
            <Flag aria-hidden className="size-3 fill-current text-warning" />
            {text.flaggedCount(flagged)}
          </li>
        ) : null}
      </ul>
      {children}
    </nav>
  );
}
