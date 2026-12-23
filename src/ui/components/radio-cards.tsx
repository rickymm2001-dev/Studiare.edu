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
   * row pone las opciones lado a lado, compactas, para pocas opciones sin descripción. tiles son botones iguales con su
   * marca y su nombre, de una a tres opciones, en fila y apilados en el teléfono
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
        <p id={legendId} className="eyebrow text-fg-muted">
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
          layout === 'tiles' && 'sm:auto-cols-fr sm:grid-flow-col',
        )}
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled === true}
            className={cn(
              // Tarjetas con esquinas grandes y borde de 2 px, en marino cuando están elegidas (D-150)
              'card-lift flex min-h-touch w-full items-center gap-3 rounded-lg border-2 border-line bg-surface px-4 py-3 text-left text-fg',
              layout === 'row' && 'flex-col justify-center gap-1 px-2 text-center',
              layout === 'tiles' &&
                'justify-center sm:flex-col sm:justify-start sm:gap-1.5 sm:px-2 sm:text-center',
              // En oscuro el borde marino casi no se separa del fondo, así que el elegido lleva además fondo y borde claro
              layout === 'tiles' &&
                'data-[state=checked]:bg-primary-soft dark:data-[state=checked]:border-primary-ink',
              'data-[state=checked]:border-primary data-[disabled]:cursor-not-allowed data-[disabled]:bg-muted',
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
                  layout === 'tiles' && 'h-6',
                )}
              >
                {option.icon}
              </span>
            ) : null}
            <span className="flex flex-col">
              <span className={cn('font-medium', layout !== 'stack' && 'text-sm leading-tight')}>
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
