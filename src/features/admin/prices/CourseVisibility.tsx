// El estado del curso en su hoja, público u oculto, con el que tiene hoy marcado. Público es que está aprobado y cualquiera
// lo ve y lo compra. Oculto sale de la tienda y quien ya lo compró lo sigue viendo. Un clic en el otro lo cambia
import { Check, EyeOff } from 'lucide-react';
import { cn } from '@/ui/cn';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';
import { text } from '../courseAdminState';

const copy = text.prices.visibility;

const OPTIONS = [
  { visible: true, label: copy.public, Icon: Check, on: 'bg-success text-surface' },
  { visible: false, label: copy.hidden, Icon: EyeOff, on: 'bg-fg-muted text-surface' },
] as const;

export function CourseVisibility({
  course,
  visible,
  busy,
  onChange,
}: {
  course: string;
  visible: boolean;
  busy: boolean;
  onChange: (visible: boolean) => void;
}) {
  return (
    <fieldset className="min-w-0" disabled={busy}>
      <legend className="sr-only">{copy.label(course)}</legend>
      <div className={segmentedList}>
        {OPTIONS.map((option) => {
          const on = option.visible === visible;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={on}
              onClick={() => {
                if (!on) onChange(option.visible);
              }}
              className={cn(
                segmentedItem(on, 'min-h-touch gap-2 text-base font-bold [&_svg]:size-5'),
                on ? option.on : 'text-fg-muted hover:text-fg',
              )}
            >
              {on ? <option.Icon aria-hidden /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
