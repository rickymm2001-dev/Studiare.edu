// Un valor para todo el curso, como el precio por clase o los meses de acceso. La cifra con su unidad y
// Guardar a su lado, que sale al cambiarla y lo pone en todo de una vez
import { useId, useState, type SyntheticEvent } from 'react';
import { Button } from '@/ui/components/button';
import { cn } from '@/ui/cn';
import { text } from '../courseAdminState';
import { useRestingBox } from './useRestingBox';

const copy = text.prices;

export function QuickSetting({
  title,
  label,
  unit,
  value,
  placeholder,
  inputMode,
  parse,
  atRest,
  invalid,
  busy,
  saveLabel,
  onSave,
  onTyping,
  className,
}: {
  title: string;
  /** Lo que oye quien usa lector de pantalla, con el nombre del curso */
  label: string;
  unit: string;
  /** Lo que tiene hoy, o vacío */
  value: string;
  placeholder: string;
  inputMode: 'decimal' | 'numeric';
  parse: (typed: string) => number | null;
  /** Cómo se escribe mientras no se está cambiando, como un precio con sus miles */
  atRest?: (value: string) => string;
  invalid: string;
  busy: boolean;
  saveLabel: string;
  onSave: (value: number) => void;
  /** Si la casilla tiene una cifra distinta a la guardada y sin mandar */
  onTyping?: (typing: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const { ref: input, editing, onFocus, onBlur } = useRestingBox();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const shown = typed ?? value;

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const parsed = parse(shown);
    if (parsed === null) {
      setError(true);
      input.current?.focus();
      return;
    }
    setError(false);
    // Desde aquí manda lo guardado, así la casilla sigue al curso si algo cambia en la tabla
    setTyped(null);
    onTyping?.(false);
    // Guardar se va con el cambio. El foco se queda en su casilla
    input.current?.focus();
    onSave(parsed);
  };

  return (
    <form onSubmit={submit} className={cn('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {title}
      </label>
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md border-[1.5px] bg-surface px-3 focus-within:outline-2 focus-within:outline-focus',
            error ? 'border-danger' : 'border-line-strong focus-within:border-indicator',
          )}
        >
          <input
            ref={input}
            id={id}
            aria-label={label}
            inputMode={inputMode}
            autoComplete="off"
            placeholder={placeholder}
            value={typed === null && !editing && atRest ? atRest(shown) : shown}
            onFocus={onFocus}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setTyped(event.target.value);
              onTyping?.(event.target.value !== value);
              setError(false);
            }}
            className="w-full min-w-0 bg-transparent text-right text-lg font-bold text-fg tabular-nums outline-none placeholder:text-sm placeholder:font-normal placeholder:text-fg-muted"
          />
          {/* Con Guardar al lado la cifra necesita el lugar, y el título ya dice de qué es */}
          {typed === null ? (
            <span aria-hidden className="text-sm text-fg-muted">
              {unit}
            </span>
          ) : null}
        </span>
        {typed === null ? null : (
          <Button
            type="submit"
            variant="tint"
            size="sm"
            className="shrink-0 max-sm:min-h-touch"
            disabled={busy}
            aria-label={saveLabel}
          >
            {copy.quick.save}
          </Button>
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="m-0 text-sm text-danger">
          {invalid}
        </p>
      ) : null}
    </form>
  );
}
