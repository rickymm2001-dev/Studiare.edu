// Grupo de opciones grandes sobre RadioGroup de Radix. Accesible con teclado y lector de pantalla.
import { RadioGroup } from 'radix-ui';
import { useId, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export interface RadioCardOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: ReactNode;
  /** La opción se ve apagada y no se puede elegir. Su descripción debe decir por qué */
  disabled?: boolean;
}

interface RadioCardsProps<T extends string> {
  legend: string;
  description?: string;
  value: T;
  options: readonly RadioCardOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
  /**
   * row pone las opciones lado a lado, compactas, para pocas opciones sin descripción. tiles son óvalos iguales con su
   * marca adentro y su nombre debajo, de una a tres opciones en fila (lámina 8 del 28 de diciembre de 2026)
   */
  layout?: 'stack' | 'row' | 'tiles';
}

export function RadioCards<T extends string>({
  legend,
  description,
  value,
  options,
  onValueChange,
  className,
  layout = 'stack',
}: RadioCardsProps<T>) {
  const legendId = useId();
  const descriptionId = useId();
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div>
        <p
          id={legendId}
          className={layout === 'tiles' ? 'm-0 text-xs text-heading' : 'eyebrow text-fg-muted'}
        >
          {legend}
        </p>
        {description ? (
          <p id={descriptionId} className="text-sm text-fg-muted">
            {description}
          </p>
        ) : null}
      </div>
      <RadioGroup.Root
        aria-labelledby={legendId}
        aria-describedby={description ? descriptionId : undefined}
        value={value}
        onValueChange={(next) => {
          const match = options.find((option) => option.value === next);
          if (match) onValueChange(match.value);
        }}
        className={cn(
          'grid gap-2',
          layout === 'row' && 'grid-cols-3',
          layout === 'tiles' && 'grid-cols-3',
        )}
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled === true}
            className={cn(
              // Tarjetas con esquinas grandes y borde de 2 px, en marino cuando están elegidas (D-150)
              layout === 'tiles'
                ? 'group flex min-w-0 flex-col items-center gap-1.5 rounded-[1.5rem] text-center text-fg'
                : 'card-lift flex min-h-touch w-full items-center gap-3 rounded-lg border-2 border-line bg-surface px-4 py-3 text-left text-fg data-[state=checked]:border-primary data-[disabled]:bg-muted',
              layout === 'row' && 'flex-col justify-center gap-1 px-2 text-center',
              'data-[disabled]:cursor-not-allowed',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-line-strong',
                layout !== 'stack' && 'sr-only',
              )}
            >
              <RadioGroup.Indicator className="size-2.5 rounded-full bg-primary" />
            </span>
            {option.icon ? (
              <span
                aria-hidden
                className={cn(
                  'flex shrink-0 items-center gap-1.5 text-fg-muted [&_svg:not([data-mark])]:size-5',
                  // El elegido va en marino con su marca en blanco. En oscuro lleva además una orilla clara
                  layout === 'tiles' &&
                    'h-[2.875rem] w-full justify-center rounded-full border-2 border-transparent bg-line transition-colors group-hover:border-line-strong group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary dark:group-data-[state=checked]:border-primary-ink [&_svg]:text-fg group-data-[state=checked]:[&_svg]:text-primary-fg',
                )}
              >
                {option.icon}
              </span>
            ) : null}
            <span className="flex flex-col">
              <span
                className={cn(
                  'font-medium',
                  layout === 'row' && 'text-sm leading-tight',
                  layout === 'tiles' && 'text-[0.6875rem] leading-tight',
                )}
              >
                {option.label}
              </span>
              {option.description ? (
                <span className="text-sm text-fg-muted">{option.description}</span>
              ) : null}
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
