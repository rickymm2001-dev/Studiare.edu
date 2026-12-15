// Un valor para todo el curso, como el precio por clase o los meses de acceso. La cifra en grande con su unidad, Guardar,
// que lo pone en todo de una vez, y Editar, que lleva a la casilla
import { Pencil } from 'lucide-react';
import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { Button } from '@/ui/components/button';
import { cn } from '@/ui/cn';
import { text } from '../courseAdminState';

const copy = text.prices;

export function QuickSetting({
  title,
  label,
  unit,
  value,
  placeholder,
  inputMode,
  parse,
  invalid,
  busy,
  saveLabel,
  editLabel,
  onSave,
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
  invalid: string;
  busy: boolean;
  saveLabel: string;
  editLabel: string;
  onSave: (value: number) => void;
  className?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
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
    onSave(parsed);
  };

  return (
    <form onSubmit={submit} className={cn('flex min-w-0 flex-col gap-3.5', className)}>
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-xl font-semibold tracking-tight text-fg">
          {title}
        </label>
        <span
          className={cn(
            'flex min-h-12 items-center gap-3 rounded-md border-[1.5px] bg-surface px-3 focus-within:outline-2 focus-within:outline-focus',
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
            value={shown}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(false);
            }}
            className="w-full min-w-0 bg-transparent text-right text-2xl font-bold text-fg outline-none placeholder:text-base placeholder:font-normal placeholder:text-fg-muted"
          />
          <span aria-hidden className="text-base text-fg">
            {unit}
          </span>
        </span>
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-sm text-danger">
            {invalid}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy} aria-label={saveLabel}>
          {copy.quick.save}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          aria-label={editLabel}
          onClick={() => {
            input.current?.focus();
            input.current?.select();
          }}
        >
          <Pencil aria-hidden />
          {copy.quick.edit}
        </Button>
      </div>
    </form>
  );
}
