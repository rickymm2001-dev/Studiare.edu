// Los colores de una fecha. El primero es el de su materia, que es el que trae si el alumno no elige otro
import { Check } from 'lucide-react';
import { useId } from 'react';
import type { DateColor } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { COLOR_OPTIONS, dateTone } from './dateMarks';

export function ColorDots({
  value,
  subjectTitle,
  disabled = false,
  onChange,
}: {
  value: DateColor | null;
  /** La materia de la fecha, que da el primer color */
  subjectTitle: string | null;
  disabled?: boolean;
  onChange: (color: DateColor | null) => void;
}) {
  const name = useId();
  const options = [
    {
      color: null,
      label: subjectTitle === null ? calendarDatesText.colorAutoNone : calendarDatesText.colorAuto,
      swatch: SUBJECT_TONE_CLASSES[dateTone({ color: null, subjectTitle })].solid,
    },
    ...COLOR_OPTIONS,
  ];
  return (
    <fieldset disabled={disabled} className="@container min-w-0 disabled:opacity-50">
      <legend className="sr-only">{calendarDatesText.form.color}</legend>
      {/* En un renglón si los siete caben. Si no, en dos parejos, para que no baje uno solo */}
      <div className="-mx-1.5 grid w-fit grid-cols-4 @[18.5rem]:grid-cols-7 pointer-fine:grid-cols-7">
        {options.map((option) => (
          <label
            key={option.color ?? 'materia'}
            title={option.label}
            className="grid size-9 cursor-pointer place-items-center pointer-coarse:size-touch"
          >
            <input
              type="radio"
              name={name}
              className="peer sr-only"
              checked={value === option.color}
              onChange={() => {
                onChange(option.color);
              }}
            />
            <span
              aria-hidden
              className={cn(
                'grid size-6 place-items-center rounded-full text-surface outline-offset-2 peer-checked:outline-2 peer-checked:outline-indicator peer-focus-visible:outline-3 peer-focus-visible:outline-focus',
                // El de la materia va con un anillo del mismo color, para que no parezca repetido
                option.color === null && 'border-2 border-surface ring-2 ring-line-strong',
                option.swatch,
              )}
            >
              {value === option.color ? <Check strokeWidth={3} className="size-3.5" /> : null}
            </span>
            <span className="sr-only">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
