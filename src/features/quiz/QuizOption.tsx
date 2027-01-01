// Una opción de un cuestionario. Un renglón con su radio, para una correcta y verdadero o falso, o su casilla, para
// varias correctas, y la letra. El renglón entero es la etiqueta, así un clic en cualquier parte lo marca y el teclado y el
// lector de pantalla usan el control nativo tal cual
import { Check } from 'lucide-react';
import { cn } from '@/ui/cn';

export function QuizOption({
  type,
  name,
  letter,
  text,
  checked,
  disabled = false,
  onChange,
}: {
  type: 'radio' | 'checkbox';
  /** Nombre del grupo, para que las de una pregunta formen un solo grupo */
  name: string;
  letter: string;
  text: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <li>
      <label
        className={cn(
          'press flex min-h-12 items-start gap-3 rounded-md px-3 py-3 text-lg text-fg',
          'has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus',
          checked && 'bg-primary-soft-hover',
          disabled ? 'cursor-default' : 'cursor-pointer',
          !disabled && !checked && 'hover:bg-primary-soft-hover',
        )}
      >
        {/* El control es el nativo, dibujado con la paleta. Con colores forzados por el sistema vuelve a su forma propia */}
        <span className="relative mt-px grid size-[1.15rem] shrink-0 place-items-center">
          <input
            type={type}
            name={name}
            className={cn(
              'peer m-0 size-full cursor-[inherit] appearance-none border-[1.5px] border-line-strong bg-surface outline-none checked:border-primary-ink checked:bg-primary-ink forced-colors:appearance-auto',
              type === 'radio'
                ? 'rounded-full checked:shadow-[inset_0_0_0_3px_var(--color-surface)]'
                : 'rounded-[0.3rem]',
            )}
            checked={checked}
            disabled={disabled}
            onChange={onChange}
          />
          {type === 'checkbox' ? (
            <Check
              aria-hidden
              strokeWidth={3}
              className="pointer-events-none absolute hidden size-3.5 text-surface peer-checked:block forced-colors:hidden!"
            />
          ) : null}
        </span>
        <span className="shrink-0 font-semibold text-heading">{letter}.</span>{' '}
        <span className={cn('min-w-0 break-words', checked && 'font-semibold')}>{text}</span>
      </label>
    </li>
  );
}
