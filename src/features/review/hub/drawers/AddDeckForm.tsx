// Crear un mazo propio, solo o dentro de otro
import { useEffect, useRef, useState } from 'react';
import { useDataApi } from '@/data/context';
import type { Deck } from '@/data/schemas/decks';
import { createManualDeck, DECK_NAME_MAX } from '@/data/usecases/manualDecks';
import { deckDepth, deckIndent, flattenDeckTree, MAX_DECK_DEPTH } from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { showToast } from '@/ui/components/toastStore';
import type { ReadySession } from '../../../shared/RequireSession';

const text = studyHubText.drawers;

export function AddDeckForm({
  session,
  decks,
  onCancel,
  onCreated,
}: {
  session: ReadySession;
  /** Los mazos del alumno en los que puede ir el nuevo */
  decks: readonly Deck[];
  onCancel: () => void;
  onCreated: (deck: Deck) => void;
}) {
  const api = useDataApi();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  // Al abrir se escribe de una vez. El cajón pone el foco en su X y antes anota a qué botón regresarlo al cerrar, así que
  // aquí se espera a que termine
  useEffect(() => {
    const timer = setTimeout(() => nameRef.current?.focus(), 0);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  // Un mazo del último nivel ya no admite otro adentro
  const targets = flattenDeckTree(decks).filter(
    ({ deck }) => deckDepth(decks, deck.id) < MAX_DECK_DEPTH - 1,
  );

  const create = async () => {
    if (busy) return;
    const clean = name.trim();
    if (clean === '') {
      setNameError(t.decks.nameError);
      return;
    }
    setNameError(null);
    setFailed(false);
    setBusy(true);
    try {
      const deck = await createManualDeck(api, session.user, {
        name: clean,
        parentId: parentId === '' ? null : parentId,
      });
      showToast({ text: text.created(clean) });
      onCreated(deck);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <TextField
        ref={nameRef}
        label={t.decks.nameLabel}
        value={name}
        maxLength={DECK_NAME_MAX}
        error={nameError}
        autoComplete="off"
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      {targets.length > 0 ? (
        <SelectField
          label={t.decks.parentLabel}
          value={parentId}
          options={[
            { value: '', label: t.decks.topLevel },
            ...targets.map(({ deck, depth }) => ({
              value: deck.id,
              label: `${deckIndent(depth)}${deck.name}`,
            })),
          ]}
          onChange={(event) => {
            setParentId(event.target.value);
          }}
        />
      ) : null}
      {failed ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t.decks.createError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? text.creating : text.createDeck}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}
