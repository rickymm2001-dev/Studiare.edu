// Mover una clase o una unidad a cualquier posición de una sola vez, y una clase a otra unidad del mismo curso. Las
// flechas del renglón siguen moviendo de una en una. Esto es para los saltos largos. MoveManyPanel pasa varias clases
// elegidas de una unidad a otra. Pasar a otra unidad algo que ya ven los alumnos (solo lo hace el administrador) pide
// confirmarlo antes, con lo que cambia para quien compró cada unidad. Lo que se mueve al confirmar es lo que dice la
// confirmación. Si mientras está abierta se cambia la unidad o las clases elegidas, se cierra
import { useState, type SyntheticEvent } from 'react';
import type { ContentStatus } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { ConfirmPanel } from './InstructorShared';
import { text } from './instructorState';

const copy = text.move;

export interface MoveUnit {
  id: string;
  title: string;
  /** Sin él se toma como publicada. Una que no lo está se dice en la lista */
  status?: ContentStatus;
}

/** Cómo sale una unidad en la lista de destinos. La que no está publicada lleva su estado, porque nadie ve sus clases */
const unitOptionOf = (unit: MoveUnit) => ({
  value: unit.id,
  label:
    unit.status === undefined || unit.status === 'published'
      ? unit.title
      : copy.unitOption(unit.title, text.statuses[unit.status].toLocaleLowerCase('es-MX')),
});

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
  const target = units?.find((item) => item.id === unit);
  // La unidad que dice la confirmación, fija desde que se abre
  const asking = useConfirm<string>();

  const finish = (done: Promise<boolean>) => {
    void done.then((good) => {
      if (good) onClose();
    });
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!changed) return;
    if (!otherUnit) finish(onPosition(Number(position)));
    else if (confirmUnit && target) asking.open(confirmUnit(target), unit);
    else finish(onUnit(unit));
  };

  return (
    <>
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
                // La confirmación abierta hablaba de otra unidad
                asking.close();
              }}
              options={units.map(unitOptionOf)}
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
      {asking.asked ? (
        <ConfirmPanel
          tone="primary"
          title={asking.asked.said.title}
          body={asking.asked.said.body}
          confirmLabel={asking.asked.said.confirm}
          busy={busy}
          onCancel={asking.close}
          onConfirm={() => {
            const to = asking.asked?.what;
            asking.close();
            if (to !== undefined && onUnit) finish(onUnit(to));
          }}
        />
      ) : null}
    </>
  );
}

/**
 * La confirmación abierta, con lo que dice y lo que se mueve al confirmar (what), o null. Las dos cosas quedan fijas al
 * abrirla, porque la confirmación no tapa la página y lo de atrás se puede seguir cambiando
 */
function useConfirm<T>() {
  const [asked, setAsked] = useState<{ said: MoveConfirm; what: T } | null>(null);
  return {
    asked,
    open: (said: MoveConfirm, what: T) => {
      setAsked({ said, what });
    },
    close: () => {
      setAsked(null);
    },
  };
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
  result = null,
  confirmMove,
  onToggleAll,
  onMove,
  onClose,
}: {
  id: string;
  /** Nombre del grupo, con la unidad de donde salen */
  label: string;
  /** Las clases marcadas, en su orden */
  chosen: readonly string[];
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
  /**
   * Lo que pasó al mover la última vez. Se dice en el estado del panel, que recibe el foco al terminar, mientras no se
   * marque otra clase, para que lo primero que se oiga sea el resultado y no una instrucción
   */
  result?: string | null;
  /** Si entre las elegidas hay algo que ya ven los alumnos, lo que dice la confirmación según la unidad de destino */
  confirmMove: ((unit: MoveUnit) => MoveConfirm) | null;
  onToggleAll: () => void;
  /** Pasa esas clases a esa unidad */
  onMove: (unitId: string, lessonIds: readonly string[]) => void;
  onClose: () => void;
}) {
  const [unit, setUnit] = useState(units[0]?.id ?? '');
  // Si la unidad elegida ya no está, por ejemplo porque se borró, vale la primera
  const target = units.some((item) => item.id === unit) ? unit : (units[0]?.id ?? '');

  const moving = progress !== null;
  // La unidad y las clases que dice la confirmación, fijas desde que se abre
  const asking = useConfirm<{ unitId: string; lessonIds: readonly string[] }>();
  // Si con la confirmación abierta cambia la unidad o lo elegido, ya no dice lo que se movería. Se cierra
  const asked = asking.asked?.what;
  if (
    asked &&
    (asked.unitId !== target ||
      asked.lessonIds.length !== chosen.length ||
      asked.lessonIds.some((lessonId, place) => lessonId !== chosen[place]))
  )
    asking.close();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (moving || busy || chosen.length === 0 || target === '') return;
    const unit = units.find((item) => item.id === target);
    if (confirmMove && unit)
      asking.open(confirmMove(unit), { unitId: target, lessonIds: [...chosen] });
    else onMove(target, chosen);
  };

  return (
    <>
      <form
        id={id}
        aria-label={label}
        className="flex flex-col gap-2 rounded-lg bg-muted p-3"
        onSubmit={submit}
      >
        {/* Recibe el foco cuando no queda una casilla a la mano, como al abrir sin clases que elegir o después de mover */}
        <p
          id={`${id}-estado`}
          role="status"
          tabIndex={-1}
          className="text-sm font-semibold outline-none"
        >
          {progress
            ? manyCopy.progress(Math.min(progress.done + 1, progress.total), progress.total)
            : chosen.length > 0
              ? manyCopy.count(chosen.length)
              : (result ?? (canChoose ? manyCopy.count(0) : manyCopy.noneChoosable))}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canChoose || moving}
            onClick={onToggleAll}
          >
            {allChosen && chosen.length > 0 ? manyCopy.none : manyCopy.all}
          </Button>
          <SelectField
            className="min-w-0 flex-1 basis-48"
            label={manyCopy.target}
            value={target}
            disabled={moving}
            onChange={(event) => {
              setUnit(event.target.value);
            }}
            options={units.map(unitOptionOf)}
          />
          {/* Mientras mueve no se deshabilita del todo, para que el foco no se vaya al inicio de la página */}
          <Button
            type="submit"
            size="sm"
            disabled={!moving && (busy || chosen.length === 0 || target === '')}
            aria-disabled={moving || undefined}
          >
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
      {asking.asked ? (
        <ConfirmPanel
          tone="primary"
          title={asking.asked.said.title}
          body={asking.asked.said.body}
          confirmLabel={asking.asked.said.confirm}
          busy={busy || moving}
          onCancel={asking.close}
          onConfirm={() => {
            const what = asking.asked?.what;
            asking.close();
            if (what) onMove(what.unitId, what.lessonIds);
          }}
        />
      ) : null}
    </>
  );
}
