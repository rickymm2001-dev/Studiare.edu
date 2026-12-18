// Mover una clase o una unidad a cualquier posición de una sola vez, y una clase a otra unidad del mismo curso. Las
// flechas del renglón siguen moviendo de una en una. Esto es para los saltos largos
import { useState, type SyntheticEvent } from 'react';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { text } from './instructorState';

const copy = text.move;

export interface MoveUnit {
  id: string;
  title: string;
}

export function MovePanel({
  label,
  positionLabel,
  index,
  count,
  units,
  unitId,
  unitNote,
  busy,
  onPosition,
  onUnit,
  onClose,
}: {
  /** Nombre del grupo, con lo que se mueve */
  label: string;
  positionLabel: string;
  /** Posición actual, desde 0 */
  index: number;
  count: number;
  /** Las unidades del curso, con la actual. Sin esto, o con una sola, solo se cambia la posición */
  units?: readonly MoveUnit[] | undefined;
  unitId?: string | undefined;
  /** Por qué no se ofrece cambiar de unidad, si es el caso */
  unitNote?: string | undefined;
  busy: boolean;
  /** true si quedó guardado */
  onPosition: (to: number) => Promise<boolean>;
  onUnit?: ((unitId: string) => Promise<boolean>) | undefined;
  onClose: () => void;
}) {
  const [position, setPosition] = useState(String(index));
  const [unit, setUnit] = useState(unitId ?? '');
  const canChangeUnit = units !== undefined && units.length > 1 && onUnit !== undefined;
  const otherUnit = canChangeUnit && unit !== unitId;
  const changed = otherUnit || Number(position) !== index;

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!changed) return;
    const run = otherUnit ? onUnit(unit) : onPosition(Number(position));
    void run.then((good) => {
      if (good) onClose();
    });
  };

  return (
    <form
      aria-label={label}
      className="flex flex-col gap-2 rounded-lg bg-muted p-3"
      onSubmit={submit}
    >
      <div className="flex flex-wrap items-end gap-2">
        {canChangeUnit ? (
          <SelectField
            className="min-w-0 flex-1 basis-48"
            label={copy.unitLabel}
            value={unit}
            onChange={(event) => {
              setUnit(event.target.value);
            }}
            options={units.map((item) => ({ value: item.id, label: item.title }))}
          />
        ) : null}
        <SelectField
          className="min-w-0 basis-40"
          label={positionLabel}
          value={position}
          // En otra unidad la clase llega al final. Su lugar se elige después
          disabled={otherUnit || count < 2}
          onChange={(event) => {
            setPosition(event.target.value);
          }}
          options={Array.from({ length: count }, (_, place) => ({
            value: String(place),
            label: copy.positionOption(place + 1, count),
          }))}
        />
        <Button type="submit" size="sm" disabled={busy || !changed}>
          {copy.apply}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {text.cancel}
        </Button>
      </div>
      {otherUnit ? <p className="text-sm text-fg-muted">{copy.toEndNote}</p> : null}
      {unitNote ? <p className="text-sm text-fg-muted">{unitNote}</p> : null}
    </form>
  );
}
