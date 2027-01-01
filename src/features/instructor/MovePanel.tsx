// Mover una clase o una unidad a cualquier posición de una sola vez, y una clase a otra unidad del mismo curso. Va dentro de
// un diálogo. Para acomodar una lista entera está Ordenar, y para pasar varias clases juntas, Mover varias clases. Pasar a
// otra unidad algo que ya ven los alumnos (solo lo hace el administrador) pide confirmarlo antes, con lo que cambia para
// quien compró cada unidad. Lo que se mueve al confirmar es lo que dice la confirmación
import { useState, type SyntheticEvent } from 'react';
import type { ContentStatus } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SelectField } from '@/ui/components/field';
import { unitOptionOf } from './course/moveConfirm';
import { text } from './instructorState';

const copy = text.move;

export interface MoveUnit {
  id: string;
  title: string;
  /** Sin él se toma como publicada. Una que no lo está se dice en la lista */
  status?: ContentStatus;
}

/** Lo que dice la confirmación antes de pasar a otra unidad algo que ya ven los alumnos */
export interface MoveConfirm {
  title: string;
  body: string;
  confirm: string;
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
  confirmUnit,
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
  /** Si pasarla a otra unidad se confirma antes, lo que dice la confirmación según la unidad de destino */
  confirmUnit?: ((unit: MoveUnit) => MoveConfirm) | undefined;
  /** Devuelve por qué no se pudo, o null si quedó guardado */
  onPosition: (to: number) => Promise<string | null>;
  onUnit?: ((unitId: string) => Promise<string | null>) | undefined;
  onClose: () => void;
}) {
  const [position, setPosition] = useState(String(index));
  const [unit, setUnit] = useState(unitId ?? '');
  const canChangeUnit = units !== undefined && units.length > 1 && onUnit !== undefined;
  const otherUnit = canChangeUnit && unit !== unitId;
  const changed = otherUnit || Number(position) !== index;
  const target = units?.find((item) => item.id === unit);
  // La confirmación abierta, con lo que dice y la unidad a la que pasa. Las dos cosas quedan fijas desde que se abre
  const [asked, setAsked] = useState<{ said: MoveConfirm; unitId: string } | null>(null);

  // Lo que no se pudo se dice aquí, porque el diálogo tapa el aviso de la página
  const [error, setError] = useState<string | null>(null);

  const finish = (done: Promise<string | null>) => {
    setError(null);
    void done.then((message) => {
      if (message === null) onClose();
      else setError(message);
    });
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!changed) return;
    if (!otherUnit) finish(onPosition(Number(position)));
    else if (confirmUnit && target) setAsked({ said: confirmUnit(target), unitId: unit });
    else finish(onUnit(unit));
  };

  return (
    <>
      <form aria-label={label} className="flex flex-col gap-3" onSubmit={submit}>
        <div className="flex flex-wrap gap-3">
          {canChangeUnit ? (
            <SelectField
              className="min-w-0 flex-1 basis-44"
              label={copy.unitLabel}
              value={unit}
              onChange={(event) => {
                setUnit(event.target.value);
              }}
              options={units.map(unitOptionOf)}
            />
          ) : null}
          <SelectField
            className="min-w-0 flex-1 basis-36"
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
        </div>
        {otherUnit ? <p className="m-0 text-sm text-fg-muted">{copy.toEndNote}</p> : null}
        {unitNote ? <p className="m-0 text-sm text-fg-muted">{unitNote}</p> : null}
        {error ? (
          <p role="alert" className="m-0 rounded-md bg-danger-soft p-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            {text.cancel}
          </Button>
          <Button type="submit" disabled={busy || !changed}>
            {copy.apply}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={asked !== null}
        title={asked?.said.title ?? ''}
        body={asked?.said.body ?? ''}
        confirmLabel={asked?.said.confirm ?? ''}
        cancelLabel={text.cancel}
        onCancel={() => {
          setAsked(null);
        }}
        onConfirm={() => {
          setAsked(null);
          if (asked && onUnit) finish(onUnit(asked.unitId));
        }}
      />
    </>
  );
}
