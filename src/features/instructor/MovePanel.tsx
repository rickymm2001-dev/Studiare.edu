// Mover una clase o una unidad a cualquier posición de una sola vez, y una clase a otra unidad del mismo curso. Las
// flechas del renglón siguen moviendo de una en una. Esto es para los saltos largos. MoveManyPanel pasa varias clases
// elegidas de una unidad a otra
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

const manyCopy = text.moveMany;

/**
 * Lo que acompaña a las casillas de las clases de una unidad cuando se eligen varias. Cuántas van, elegir o quitar todas
 * y a qué unidad pasarlas. Las casillas viven en cada renglón y quien lo usa lleva cuáles están marcadas. Mientras se
 * mueven dice en cuál va, y no se cierra ni cambia nada hasta que termina, porque cerrar no detendría las que faltan
 */
export function MoveManyPanel({
  id,
  label,
  chosen,
  allChosen,
  canChoose,
  units,
  notes,
  busy,
  progress,
  onToggleAll,
  onMove,
  onClose,
}: {
  id: string;
  /** Nombre del grupo, con la unidad de donde salen */
  label: string;
  /** Cuántas clases van marcadas */
  chosen: number;
  /** Ya están marcadas todas las que se pueden elegir */
  allChosen: boolean;
  /** Hay al menos una clase que se puede elegir */
  canChoose: boolean;
  /** Las otras unidades del curso, sin la de donde salen */
  units: readonly MoveUnit[];
  /** Por qué alguna clase no se puede elegir, si es el caso */
  notes: readonly string[];
  busy: boolean;
  /** En cuál va mientras se mueven, o null */
  progress: { done: number; total: number } | null;
  onToggleAll: () => void;
  onMove: (unitId: string) => void;
  onClose: () => void;
}) {
  const [unit, setUnit] = useState(units[0]?.id ?? '');
  // Si la unidad elegida ya no está, por ejemplo porque se borró, vale la primera
  const target = units.some((item) => item.id === unit) ? unit : (units[0]?.id ?? '');

  const moving = progress !== null;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (moving || chosen === 0 || target === '') return;
    onMove(target);
  };

  return (
    <form
      id={id}
      aria-label={label}
      className="flex flex-col gap-2 rounded-lg bg-muted p-3"
      onSubmit={submit}
    >
      <p role="status" className="text-sm font-semibold">
        {progress
          ? manyCopy.progress(Math.min(progress.done + 1, progress.total), progress.total)
          : manyCopy.count(chosen)}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!canChoose || moving}
          onClick={onToggleAll}
        >
          {allChosen && chosen > 0 ? manyCopy.none : manyCopy.all}
        </Button>
        <SelectField
          className="min-w-0 flex-1 basis-48"
          label={manyCopy.target}
          value={target}
          disabled={moving}
          onChange={(event) => {
            setUnit(event.target.value);
          }}
          options={units.map((item) => ({ value: item.id, label: item.title }))}
        />
        <Button type="submit" size="sm" disabled={busy || moving || chosen === 0 || target === ''}>
          {moving ? manyCopy.working : manyCopy.apply}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={moving} onClick={onClose}>
          {text.cancel}
        </Button>
      </div>
      <p className="text-sm text-fg-muted">{manyCopy.toEndNote}</p>
      {notes.map((note) => (
        <p key={note} className="text-sm text-fg-muted">
          {note}
        </p>
      ))}
    </form>
  );
}
