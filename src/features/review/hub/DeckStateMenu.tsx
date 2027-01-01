// El estado de un mazo, activo, en mantenimiento, en pausa o sin prioridad. El icono que lo marca en la lista y el menú que lo
// cambia, igual en el renglón y en la hoja. Cada opción dice qué va a pasar con sus tarjetas. En el renglón el botón es texto
// gris y toma forma al señalarlo, porque el encabezado del grupo ya dice el estado
import { ChevronDown } from 'lucide-react';
import { DECK_STATES, type DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Menu, MenuLabel, MenuRadioGroup, MenuRadioItem } from '@/ui/components/menu';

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

/** Callado mientras no se señala su renglón (group/row), no tiene el foco y no está abierto */
const QUIET =
  'border-transparent bg-transparent text-fg-muted group-hover/row:border-line group-hover/row:bg-surface group-hover/row:text-fg group-focus-within/row:border-line group-focus-within/row:bg-surface group-focus-within/row:text-fg hover:border-line-strong hover:bg-surface data-[state=open]:border-line-strong data-[state=open]:bg-surface data-[state=open]:text-fg';
/** Con el dedo no hay a dónde señalar, así que ahí la flecha se queda a la vista */
const QUIET_ARROW =
  'transition-opacity duration-150 [@media(hover:hover)]:opacity-0 group-hover/row:opacity-100! group-focus-within/row:opacity-100! group-data-[state=open]/state:opacity-100!';

export function DeckStateMenu({
  name,
  state,
  onChange,
  align = 'end',
  quiet = false,
  className,
}: {
  name: string;
  state: DeckState;
  onChange: (state: DeckState) => void;
  align?: 'start' | 'end';
  /** En la lista, para que no salga una píldora igual en cada renglón */
  quiet?: boolean;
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
            'group/state min-h-touch gap-1.5 px-3 font-semibold text-fg pointer-fine:min-h-9 [&_svg]:size-4',
            quiet && QUIET,
            className,
          )}
        >
          <DeckStateIcon state={state} />
          {text.names[state]}
          <ChevronDown aria-hidden className={cn('text-fg-muted', quiet && QUIET_ARROW)} />
        </Button>
      }
    >
      <DeckStateOptions state={state} onChange={onChange} />
    </Menu>
  );
}

/** Las cuatro opciones, para este menú y para el de los tres puntos */
export function DeckStateOptions({
  state,
  onChange,
  brief = false,
}: {
  state: DeckState;
  onChange: (state: DeckState) => void;
  /** Sin su explicación, donde van junto a otras acciones */
  brief?: boolean;
}) {
  return (
    <MenuRadioGroup
      aria-label={text.menu}
      value={state}
      onValueChange={(value) => {
        const next = DECK_STATES.find((option) => option === value);
        if (next && next !== state) onChange(next);
      }}
    >
      <MenuLabel>{text.menu}</MenuLabel>
      {DECK_STATES.map((option) => (
        <MenuRadioItem key={option} value={option} className={brief ? undefined : 'py-2'}>
          <DeckStateIcon state={option} />
          <span className="flex min-w-0 flex-col">
            {text.names[option]}
            {brief ? null : (
              <span className="text-sm font-normal text-fg-muted">{text.meaning[option]}</span>
            )}
          </span>
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}
