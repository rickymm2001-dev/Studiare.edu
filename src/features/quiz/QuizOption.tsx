// Una opción de un cuestionario. Tarjeta píldora con la letra en un círculo, como las del examen. Un radio para
// una correcta y verdadero o falso, y una casilla para varias correctas. El control nativo cubre toda la tarjeta,
// invisible, así un clic en cualquier parte lo marca y el teclado y el lector de pantalla lo usan tal cual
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
    <li
      className={cn(
        'flex items-stretch rounded-lg border-[1.5px] border-line bg-surface transition-colors',
        'has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus',
        !disabled && !checked && 'hover:border-indicator',
        checked && 'border-primary bg-primary-soft',
      )}
    >
      <label
        className={cn(
          'relative flex min-w-0 flex-1 items-center gap-4 py-3 pl-3.5 pr-3',
          disabled ? 'cursor-default' : 'cursor-pointer',
        )}
      >
        <input
          type={type}
          name={name}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
        <span
          aria-hidden
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-extrabold text-heading tabular-nums',
            checked && 'bg-primary text-primary-fg',
          )}
        >
          {letter}
        </span>
        <span className={cn('text-base leading-relaxed', checked && 'font-semibold')}>
          <span className="sr-only">{letter}. </span>
          {text}
        </span>
      </label>
    </li>
  );
}
