// El estado de un mazo, activo, en mantenimiento, en pausa o sin prioridad. El icono que lo marca en la lista y el menú que lo
// cambia, igual en el renglón y en la hoja. Cada opción dice qué va a pasar con sus tarjetas
import { ChevronDown } from 'lucide-react';
import { DECK_STATES, type DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Menu, MenuCheckItem, MenuLabel } from '@/ui/components/menu';

const text = studyHubText.states;

const TONE: Record<DeckState, string> = {
  active: 'text-primary-ink',
  maintenance: 'text-warning',
  paused: 'text-fg-muted',
  low: 'text-fg-muted',
};

/** Cada estado tiene su forma además de su color. Un triángulo, un punto, dos barras y un círculo punteado */
export function DeckStateIcon({ state, className }: { state: DeckState; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      className={cn('size-4 shrink-0', TONE[state], className)}
    >
      <circle cx="12" cy="12" r="9" {...(state === 'low' ? { strokeDasharray: '3.4 3.6' } : {})} />
      {state === 'active' ? (
        <path d="M12 7.6l4.6 7.6H7.4z" fill="currentColor" stroke="none" />
      ) : null}
      {state === 'maintenance' ? (
        <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
      ) : null}
      {state === 'paused' ? <path d="M10 9v6M14 9v6" /> : null}
    </svg>
  );
}

export function DeckStateMenu({
  name,
  state,
  onChange,
  align = 'end',
  className,
}: {
  name: string;
  state: DeckState;
  onChange: (state: DeckState) => void;
  align?: 'start' | 'end';
  className?: string;
}) {
  return (
    <Menu
      align={align}
      trigger={
        <Button
          variant="light"
          size="sm"
          aria-label={text.of(name, text.names[state])}
          className={cn(
            'min-h-touch gap-1.5 px-3 font-semibold text-fg pointer-fine:min-h-9 [&_svg]:size-4',
            className,
          )}
        >
          <DeckStateIcon state={state} />
          {text.names[state]}
          <ChevronDown aria-hidden className="text-fg-muted" />
        </Button>
      }
    >
      <MenuLabel>{text.menu}</MenuLabel>
      {DECK_STATES.map((option) => (
        <MenuCheckItem
          key={option}
          checked={option === state}
          className="py-2"
          onSelect={() => {
            if (option !== state) onChange(option);
          }}
        >
          <DeckStateIcon state={option} />
          <span className="flex min-w-0 flex-col">
            {text.names[option]}
            <span className="text-sm font-normal text-fg-muted">{text.meaning[option]}</span>
          </span>
        </MenuCheckItem>
      ))}
    </Menu>
  );
}
