// Interruptor en píldora, marino cuando está prendido y con la perilla blanca (D-150). Salió de Apariencia para que lo usen
// todas las pantallas. Es un botón con role switch, así que se prende con Espacio o Enter
import { useId } from 'react';
import { cn } from '@/ui/cn';

interface SwitchProps {
  /** Para que una etiqueta lo prenda con htmlFor */
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Id del texto visible que le da nombre */
  labelledBy: string;
  describedBy?: string | undefined;
}

/** Solo el interruptor, para un renglón que ya trae su texto. Con texto propio va SwitchField */
export function Switch({
  id,
  checked,
  onChange,
  disabled = false,
  labelledBy,
  describedBy,
}: SwitchProps) {
  return (
    <button
      {...(id ? { id } : {})}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => {
        onChange(!checked);
      }}
      className={cn(
        // El área que se toca llega a 44 px aunque la píldora mida 28
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.75 transition-colors duration-(--enarm-t-base) before:absolute before:-inset-y-2 before:inset-x-0 before:content-[""] disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-line-strong',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-5.5 rounded-full bg-primary-fg shadow-card transition-transform duration-(--enarm-t-base) ease-(--enarm-ease)',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

/** Interruptor con su etiqueta visible a la izquierda y su ayuda */
export function SwitchField({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const hintId = hint ? `${id}-ayuda` : undefined;
  return (
    <div className="flex min-h-touch items-center justify-between gap-4">
      {/* Tocar el texto también lo prende */}
      <label
        htmlFor={`${id}-control`}
        className={cn('flex min-w-0 flex-col gap-0.5', disabled && 'opacity-50')}
      >
        <span id={id} className="font-semibold text-fg">
          {label}
        </span>
        {hint ? (
          <span id={hintId} className="text-sm text-fg-muted">
            {hint}
          </span>
        ) : null}
      </label>
      <Switch
        id={`${id}-control`}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        labelledBy={id}
        describedBy={hintId}
      />
    </div>
  );
}
