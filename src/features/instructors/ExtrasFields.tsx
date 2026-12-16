// Los seis datos opcionales del perfil del instructor (lámina 7 del PPT de vistas). Los mismos campos en el panel del
// instructor y en la ficha que llena el administrador
import {
  EXTRA_KEYS,
  EXTRA_MAX,
  type ExtraKey,
  type InstructorExtras,
} from '@/data/instructor/extras';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { TextAreaField } from '@/ui/components/field';

const labels = instructorsLaneText.page.extras;
const hints = instructorsLaneText.panel.extrasHints;

export function ExtrasFields({
  value,
  onChange,
  className,
}: {
  value: InstructorExtras;
  onChange: (next: InstructorExtras) => void;
  /** Clase de cada campo, para acomodarlo en la rejilla de quien lo usa */
  className?: string;
}) {
  return (
    <>
      {EXTRA_KEYS.map((key: ExtraKey) => (
        <TextAreaField
          key={key}
          className={className}
          label={labels[key]}
          hint={hints[key]}
          rows={2}
          maxLength={EXTRA_MAX}
          value={value[key] ?? ''}
          onChange={(event) => {
            onChange({ ...value, [key]: event.target.value });
          }}
        />
      ))}
    </>
  );
}
