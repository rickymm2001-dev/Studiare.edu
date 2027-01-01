// Mis calendarios. Una casilla por cada cosa que el Calendario sabe pintar, y con fechas propias el interruptor de solo
// exámenes. Solo cambia lo que se ve en este navegador
import { Check } from 'lucide-react';
import { useId } from 'react';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { SwitchField } from '@/ui/components/switch';
import type { CalendarOption } from './dateMarks';

const text = studentCalendarText.calendars;

export function MyCalendars({
  options,
  hidden,
  onlyExams,
  onToggle,
  onOnlyExams,
  bare = false,
  hint = text.hint,
}: {
  options: readonly CalendarOption[];
  hidden: ReadonlySet<string>;
  /** null sin fechas propias, y entonces el interruptor no sale */
  onlyExams: boolean | null;
  onToggle: (key: string) => void;
  onOnlyExams: (next: boolean) => void;
  /** Dentro de un diálogo, que ya trae el título */
  bare?: boolean;
  /** Qué vistas cambian */
  hint?: string;
}) {
  const id = useId();
  // En la columna es una zona de la pantalla. En el diálogo va debajo del título del diálogo
  const Title = bare ? 'h3' : 'h2';
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <Title id={id} className={cn('pl-1.5 text-sm font-bold', bare && 'sr-only')}>
        {text.title}
      </Title>
      <ul className="flex flex-col">
        {options.map((option) => (
          <li key={option.key}>
            <label className="flex min-h-touch cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-base hover:bg-muted @[66rem]:pointer-fine:min-h-8">
              {/* La casilla va del color de su calendario. Apagada queda solo la orilla */}
              <span
                className={cn(
                  'relative grid size-4.5 shrink-0 place-items-center rounded has-disabled:opacity-50',
                  option.swatch,
                )}
              >
                <input
                  type="checkbox"
                  className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded forced-colors:appearance-auto"
                  checked={!hidden.has(option.key)}
                  // Solo exámenes manda sobre las casillas de lo que no es un examen
                  disabled={onlyExams === true && !option.key.startsWith('subject:')}
                  onChange={() => {
                    onToggle(option.key);
                  }}
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0.5 rounded-xs bg-surface peer-checked:hidden forced-colors:hidden"
                />
                <Check
                  aria-hidden
                  strokeWidth={3.5}
                  className="pointer-events-none relative hidden size-3 text-surface peer-checked:block forced-colors:hidden"
                />
              </span>
              <span className="min-w-0 flex-1 break-words">{option.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {onlyExams === null ? null : (
        <div className="mt-1 border-t border-line px-1.5 pt-1 text-sm">
          <SwitchField label={text.onlyExams} checked={onlyExams} onChange={onOnlyExams} />
        </div>
      )}
      <p className="px-1.5 text-sm text-fg-muted">{hint}</p>
    </section>
  );
}
