// Los colores de una fecha. El primero es el de su materia, que es el que trae si el alumno no elige otro. Va con su nombre
// a la vista, porque es igual a uno de los otros seis y solo el color no lo explica
import { Check } from 'lucide-react';
import { useId } from 'react';
import type { DateColor } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { autoColor, COLOR_OPTIONS } from './dateMarks';

export function ColorDots({
  value,
  subjectTitle,
  needsSubject = false,
  disabled = false,
  onChange,
}: {
  value: DateColor | null;
  /** La materia de la fecha, que da el primer color */
  subjectTitle: string | null;
  /** Un examen siempre lleva materia. Mientras no la elige, la primera opción ya dice de dónde saldrá el color */
  needsSubject?: boolean;
  disabled?: boolean;
  onChange: (color: DateColor | null) => void;
}) {
  const name = useId();
  const auto = autoColor(subjectTitle, needsSubject);
  const radio = (color: DateColor | null) => (
    <input
      type="radio"
      name={name}
      className="peer sr-only"
      checked={value === color}
      onChange={() => {
        onChange(color);
      }}
    />
  );
  return (
    <fieldset disabled={disabled} className="@container min-w-0 disabled:opacity-50">
      <legend className="sr-only">{calendarDatesText.form.color}</legend>
      <div className="flex flex-wrap items-center gap-x-1 @max-[16.5rem]:gap-x-0">
        <label
          title={auto.label}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong py-0.5 pr-3 pl-1 text-sm font-semibold whitespace-nowrap text-fg transition-colors duration-150 hover:bg-muted has-checked:border-indicator has-checked:bg-primary-soft has-checked:text-heading has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus motion-reduce:transition-none pointer-coarse:min-h-touch pointer-coarse:pl-2.5 @max-[16.5rem]:pointer-coarse:px-2"
        >
          {radio(null)}
          <Swatch chosen={value === null} className={auto.swatch} />
          <span aria-hidden>{auto.short}</span>
          <span className="sr-only">{auto.label}</span>
        </label>
        {/* Con el dedo los seis van en su renglón. En lo más angosto no caben juntos, y dos suben junto al primero */}
        <div className="flex @max-[16.5rem]:pointer-coarse:contents">
          {COLOR_OPTIONS.map(({ color, label, swatch }) => (
            <label
              key={color}
              title={label}
              className="grid h-9 w-7.5 cursor-pointer place-items-center pointer-coarse:size-touch"
            >
              {radio(color)}
              <Swatch
                chosen={value === color}
                className={cn(
                  'outline-offset-2 peer-checked:outline-2 peer-checked:outline-indicator peer-focus-visible:outline-3 peer-focus-visible:outline-focus',
                  swatch,
                )}
              />
              <span className="sr-only">{label}</span>
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

/** El círculo de un color, con su palomita si es el elegido */
export function Swatch({ chosen, className }: { chosen: boolean; className: string }) {
  return (
    <span aria-hidden className={cn('grid size-5.5 place-items-center rounded-full', className)}>
      {chosen ? <Check strokeWidth={3} className="size-3.5" /> : null}
    </span>
  );
}
