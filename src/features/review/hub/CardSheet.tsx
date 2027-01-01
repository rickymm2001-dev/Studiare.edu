// La hoja de una tarjeta encontrada. Usa el mismo panel de Buscar tarjetas, con sus dos caras, editar, suspender y
// reiniciar, y le suma moverla a otro mazo y borrarla. Esas dos solo salen en las tarjetas que el alumno puede editar
import { FolderInput, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useDataApi } from '@/data/context';
import { isEditableDeck, type Deck, type Note } from '@/data/schemas/decks';
import { deleteManualNote, isFromOutline } from '@/data/usecases/manualDecks';
import { moveNotes } from '@/data/usecases/organize';
import type { CardSearchRow } from '@/engines/cardSearch';
import { deckIndent, flattenDeckTree } from '@/engines/deckTree';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SelectField } from '@/ui/components/field';
import { showToast } from '@/ui/components/toastStore';
import { CardPanel } from '../../explore/CardPanel';
import type { ReadySession } from '../../shared/RequireSession';
import type { CardFaces } from '../study';

const text = studyHubText.card;

export function CardSheet({
  session,
  readOnly,
  row,
  note,
  decks,
  ownDecks,
  faces,
  nowMs,
  onClose,
  onDirtyChange,
}: {
  session: ReadySession;
  readOnly: boolean;
  row: CardSearchRow;
  note: Note | undefined;
  decks: readonly Deck[];
  /** Los mazos a los que se puede mover */
  ownDecks: readonly Deck[];
  faces: CardFaces | null;
  nowMs: number;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const titleId = useId();
  const deck = decks.find((entry) => entry.id === note?.deckId);
  const own =
    !readOnly &&
    note !== undefined &&
    note.origin !== 'preloaded' &&
    !isFromOutline(note) &&
    deck !== undefined &&
    isEditableDeck(deck, session.user.id);
  return (
    <div className="flex flex-col gap-3">
      <CardPanel
        session={session}
        readOnly={readOnly}
        row={row}
        note={note}
        deck={deck}
        faces={faces}
        nowMs={nowMs}
        titleId={titleId}
        onClose={onClose}
        onDirtyChange={onDirtyChange}
      />
      {own ? (
        <OwnCardActions session={session} note={note} ownDecks={ownDecks} onRemoved={onClose} />
      ) : null}
    </div>
  );
}

function OwnCardActions({
  session,
  note,
  ownDecks,
  onRemoved,
}: {
  session: ReadySession;
  note: Note;
  ownDecks: readonly Deck[];
  onRemoved: () => void;
}) {
  const api = useDataApi();
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState('');
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const targets = flattenDeckTree(ownDecks).filter(({ deck }) => deck.id !== note.deckId);
  const chosen = targets.some(({ deck }) => deck.id === target)
    ? target
    : (targets[0]?.deck.id ?? '');

  const run = async (job: () => Promise<void>, failed: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } catch {
      showToast({ text: failed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <div className="flex flex-wrap gap-1">
        {targets.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-touch sm:min-h-9"
            aria-expanded={moving}
            onClick={() => {
              setMoving(!moving);
            }}
          >
            <FolderInput aria-hidden />
            {text.move}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="min-h-touch text-danger sm:min-h-9"
          onClick={() => {
            setRemoving(true);
          }}
        >
          <Trash2 aria-hidden />
          {text.remove}
        </Button>
      </div>
      {moving && targets.length > 0 ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await moveNotes(api, session.user, [note.id], chosen);
              setMoving(false);
              showToast({ text: text.moved });
            }, text.moveError);
          }}
        >
          <SelectField
            className="min-w-0 flex-1"
            label={text.moveTo}
            value={chosen}
            options={targets.map(({ deck, depth }) => ({
              value: deck.id,
              label: `${deckIndent(depth)}${deck.name}`,
            }))}
            onChange={(event) => {
              setTarget(event.target.value);
            }}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            {text.moveHere}
          </Button>
        </form>
      ) : null}
      <ConfirmDialog
        open={removing}
        danger
        busy={busy}
        title={text.removeTitle}
        body={text.removeBody}
        confirmLabel={text.remove}
        cancelLabel={text.keep}
        onCancel={() => {
          setRemoving(false);
        }}
        onConfirm={() => {
          void run(async () => {
            await deleteManualNote(api, session.user, note.id);
            setRemoving(false);
            onRemoved();
            showToast({ text: text.removed });
          }, text.removeError);
        }}
      />
    </div>
  );
}
