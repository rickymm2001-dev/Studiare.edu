// La barra de Mover varias clases. Dice cuántas van elegidas, a qué unidad pasan y, mientras se mueven, en cuál va. Las casillas
// están en los renglones. Si entre lo elegido hay algo que ya ven los alumnos, el administrador lo confirma antes. Sigue abierta
// al terminar, para la siguiente tanda, hasta que se toca Listo. La barra va pegada arriba, así que solo lleva lo que se usa. Lo
// que hay que saber antes de mover va debajo y se recorre con la lista (MoveManyNotes)
import { Info } from 'lucide-react';
import { useRef, type SyntheticEvent } from 'react';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SelectField } from '@/ui/components/field';
import type { MoveUnit } from '../MovePanel';
import { text } from '../instructorState';
import { afterDialog } from './courseActions';
import { unitOptionOf } from './moveConfirm';
import type { Picking } from './useMoveMany';

const copy = text.moveMany;
const NOTES_ID = 'mover-notas';

export function MoveManyBar({
  picking,
  units,
  busy,
  onDone,
}: {
  picking: Picking;
  units: readonly MoveUnit[];
  busy: boolean;
  onDone: () => void;
}) {
  const box = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const { progress, chosen, going, target, asked } = picking;
  const moving = progress !== null;
  const said = moving ? null : picking.result;
  const failed = said !== null && !said.good;
  const stuck = chosen > 0 && target !== '' && going === 0;

  // Lo movido ya no está elegido, y el botón se apaga con el foco puesto. El foco pasa a lo que pasó. Si mientras tanto se fue
  // a otra parte de la página, no se le quita
  const settle = () => {
    afterDialog(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now.isConnected && !box.current?.contains(now)) return;
      status.current?.focus({ preventScroll: true });
    });
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!busy) picking.move(settle);
  };

  return (
    <>
      <form
        ref={box}
        aria-label={copy.button}
        aria-describedby={NOTES_ID}
        onSubmit={submit}
        // En el teléfono son dos renglones, lo que va y Listo arriba, y a dónde y Mover abajo. El orden para el teclado no cambia
        className="animate-rise grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-primary-soft p-3 shadow-card sm:flex sm:flex-wrap sm:pl-5"
      >
        {/* Lo que no se movió puede ser largo. Se recorre adentro para que la barra no tape la lista, y por eso ahí sí se llega
            con el teclado */}
        <p
          ref={status}
          id="mover-estado"
          role="status"
          tabIndex={failed ? 0 : -1}
          className={cn(
            'm-0 min-w-0 text-base font-semibold sm:flex-1 sm:basis-56',
            failed
              ? 'max-h-24 overflow-y-auto rounded-sm text-danger focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus'
              : 'text-fg outline-none',
          )}
        >
          {progress
            ? copy.progress(Math.min(progress.done + 1, progress.total), progress.total)
            : said
              ? said.said
              : stuck
                ? copy.alreadyThere
                : chosen > 0 || picking.canChoose
                  ? copy.count(chosen)
                  : copy.noneChoosable}
        </p>
        <SelectField
          className="min-w-0 max-sm:row-start-2 sm:max-w-72 sm:flex-1 sm:basis-44"
          label={copy.target}
          labelHidden
          value={target}
          disabled={moving}
          onChange={(event) => {
            picking.setTarget(event.target.value);
          }}
          options={[{ value: '', label: copy.targetEmpty }, ...units.map(unitOptionOf)]}
        />
        {/* Mientras mueve no se apaga del todo, para que el foco no se vaya al inicio de la página */}
        <Button
          type="submit"
          variant="light"
          className="max-sm:row-start-2"
          disabled={!moving && (busy || going === 0)}
          aria-disabled={moving || undefined}
        >
          {moving ? copy.working : copy.apply}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="max-sm:col-start-2 max-sm:row-start-1"
          disabled={moving}
          onClick={onDone}
        >
          {copy.finish}
        </Button>
      </form>
      <ConfirmDialog
        open={asked !== null}
        title={asked?.said.title ?? ''}
        body={asked?.said.body ?? ''}
        confirmLabel={asked?.said.confirm ?? ''}
        cancelLabel={text.cancel}
        onCancel={picking.cancelConfirm}
        onConfirm={() => {
          picking.confirm(settle);
        }}
      />
    </>
  );
}

/**
 * Lo que hay que saber antes de mover, debajo de la barra y fuera de ella. Dónde quedan las clases se dice desde el principio,
 * porque si saliera al marcar la primera, la lista se recorrería bajo el dedo
 */
export function MoveManyNotes({ picking }: { picking: Picking }) {
  return (
    <div id={NOTES_ID} className="flex gap-2 px-3 text-sm text-fg-muted sm:px-5">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex min-w-0 flex-col gap-1.5">
        {[copy.toEndNote, ...picking.notes].map((note) => (
          <p key={note} className="m-0 max-w-[100ch]">
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}
