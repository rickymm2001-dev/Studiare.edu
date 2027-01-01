// La barra de Mover varias clases. Dice cuántas van elegidas, a qué unidad pasan y, mientras se mueven, en cuál va. Las casillas
// están en los renglones. Si entre lo elegido hay algo que ya ven los alumnos, el administrador lo confirma antes. Sigue abierta
// al terminar, para la siguiente tanda, hasta que se toca Listo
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
  const { progress, chosen, going, target, asked, notes } = picking;
  const moving = progress !== null;
  const said = moving ? null : picking.result;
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
        onSubmit={submit}
        className="animate-rise flex flex-col gap-1.5 rounded-lg bg-primary-soft p-3 shadow-card sm:pl-5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p
            ref={status}
            id="mover-estado"
            role="status"
            tabIndex={-1}
            className={cn(
              'm-0 min-w-0 flex-1 basis-56 text-base font-semibold outline-none',
              said && !said.good ? 'text-danger' : 'text-fg',
            )}
          >
            {progress
              ? copy.progress(Math.min(progress.done + 1, progress.total), progress.total)
              : said
                ? said.said
                : chosen > 0 || picking.canChoose
                  ? copy.count(chosen)
                  : copy.noneChoosable}
          </p>
          <SelectField
            className="min-w-0 flex-1 basis-44 sm:max-w-72"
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
            disabled={!moving && (busy || going === 0)}
            aria-disabled={moving || undefined}
          >
            {moving ? copy.working : copy.apply}
          </Button>
          <Button type="button" variant="ghost" disabled={moving} onClick={onDone}>
            {copy.finish}
          </Button>
        </div>
        {stuck ? <p className="m-0 text-sm text-fg-muted">{copy.alreadyThere}</p> : null}
        {going > 0 && !moving ? (
          <p className="m-0 text-sm text-fg-muted">{copy.toEndNote}</p>
        ) : null}
        {notes.map((note) => (
          <p key={note} className="m-0 text-sm text-fg-muted">
            {note}
          </p>
        ))}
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
