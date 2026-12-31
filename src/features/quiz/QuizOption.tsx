// Una opción de un cuestionario. Un renglón con su radio, para una correcta y verdadero o falso, o su casilla, para
// varias correctas, y la letra. El renglón entero es la etiqueta, así un clic en cualquier parte lo marca y el teclado y el
// lector de pantalla usan el control nativo tal cual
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
        <input
          type={type}
          name={name}
          className="m-0 mt-px size-[1.15rem] shrink-0 cursor-[inherit] accent-[var(--color-primary-ink)] outline-none"
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
        <span className="shrink-0 font-semibold text-heading">{letter}.</span>{' '}
        <span className={cn('min-w-0 break-words', checked && 'font-semibold')}>{text}</span>
      </label>
    </li>
  );
}
