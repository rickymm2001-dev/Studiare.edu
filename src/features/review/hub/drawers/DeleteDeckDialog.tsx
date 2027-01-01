// Confirmar que se elimina un mazo. Dice cuántas tarjetas se van con él y avisa si adentro vive un apunte, porque el apunte
// se queda y sus tarjetas no
import { useState } from 'react';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import type { Deck } from '@/data/schemas/decks';
import { deleteManualDeck } from '@/data/usecases/manualDecks';
import { descendantIds } from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { ConfirmDialog } from '@/ui/components/dialog';
import { showToast } from '@/ui/components/toastStore';
import type { ReadySession } from '../../../shared/RequireSession';
import type { HubNode } from '../hubModel';

const text = studyHubText.deck;

export function DeleteDeckDialog({
  session,
  node,
  decks,
  onCancel,
  onRemoved,
}: {
  session: ReadySession;
  node: HubNode;
  decks: readonly Deck[];
  onCancel: () => void;
  onRemoved: () => void;
}) {
  const api = useDataApi();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const outlines = useLiveData(() => api.repos.outlines.list(), [api.repos]);
  const doomed = descendantIds(decks, node.id);
  const inside = (outlines ?? []).filter(
    (outline) => outline.ownerId === session.user.id && doomed.has(outline.deckId),
  ).length;

  const remove = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await deleteManualDeck(api, session.user, node.id);
      showToast({ text: text.removed(node.name) });
      onRemoved();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open
      danger
      busy={busy}
      title={t.decks.confirmDelete(node.name)}
      body={text.removeBody(node.total, node.inside)}
      confirmLabel={text.remove}
      cancelLabel={text.keep}
      onConfirm={() => {
        void remove();
      }}
      onCancel={onCancel}
    >
      {inside > 0 ? <p className="text-sm">{t.decks.confirmDeleteOutlines(inside)}</p> : null}
      {failed ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t.decks.deleteError}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
