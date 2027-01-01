// El aviso de lo último que se hizo en la pantalla de una clase o de un cuestionario. Va pegado arriba, porque lo que se tocó puede
// estar muy abajo. Lo que salió bien se quita solo para no tapar, y una falla se queda hasta que se cierra
import { X } from 'lucide-react';
import { useContext, useEffect, useRef } from 'react';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import { cn } from '@/ui/cn';
import { ActionNote } from '../InstructorShared';
import { text } from '../instructorState';

/** Da tiempo de leerlo. Uno largo se queda más */
const noteMs = (words: string) => Math.max(8000, words.length * 65);

export interface ScreenSaid {
  /** busy es algo que va en camino. No se cierra, lo que pase después toma su lugar */
  kind: 'ok' | 'error' | 'busy';
  text: string;
}

export function ScreenNote({ note, onClose }: { note: ScreenSaid | null; onClose: () => void }) {
  const inBar = useContext(ViewBarSlotContext) !== null;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (note?.kind !== 'ok') return;
    const timer = setTimeout(() => {
      close.current();
    }, noteMs(note.text));
    return () => {
      clearTimeout(timer);
    };
  }, [note]);
  // Al cerrarlo, el foco regresa a donde estaba antes de llegar a su botón
  const before = useRef<HTMLElement | null>(null);
  const waits = note?.kind === 'busy';
  return (
    <div
      className={
        note
          ? cn(
              'sticky z-20 max-w-full self-start rounded-lg shadow-md',
              waits ? '' : '[&>p]:pr-13',
              // En un teléfono acostado las barras de arriba se van al bajar
              inBar ? 'top-4' : 'top-30 short:top-4',
            )
          : 'contents'
      }
    >
      {note?.kind === 'busy' ? (
        <p role="status" className="m-0 rounded-lg bg-primary-soft p-3 text-sm text-heading">
          {note.text}
        </p>
      ) : (
        <ActionNote note={note === null ? null : { kind: note.kind, text: note.text }} />
      )}
      {note && !waits ? (
        <button
          type="button"
          aria-label={text.subject.closeNote}
          onFocus={(event) => {
            before.current =
              event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
          }}
          onClick={() => {
            const last = before.current;
            onClose();
            (last?.isConnected ? last : document.querySelector<HTMLElement>('h1'))?.focus({
              preventScroll: true,
            });
          }}
          className={cn(
            'absolute top-1 right-1 grid size-9 cursor-pointer place-items-center rounded-full hover:bg-surface/60 pointer-coarse:top-0 pointer-coarse:right-0 pointer-coarse:size-touch',
            note.kind === 'ok' ? 'text-success' : 'text-danger',
          )}
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
