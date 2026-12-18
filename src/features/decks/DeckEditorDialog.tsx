// Editor de las tarjetas de un mazo hecho a mano (3.1). Lista las tarjetas del mazo y deja agregar,
// editar y borrar, básicas, básicas con tarjeta inversa o con huecos al estilo Anki. Todo es texto
// plano que se guarda escapado. Una tarjeta nueva aparece en Repasar al guardarla. Cerrar el editor o abrir otra
// tarjeta con algo escrito y sin guardar pregunta antes, y sin cambios pasa directo.
import { Pencil, Trash2, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { htmlToText } from '@/data/content/plainText';
import { useDataApi } from '@/data/context';
import { saveNoteAndSignals } from '@/data/usecases/aiCards';
import { useLiveData } from '@/data/hooks';
import type { Deck, Note } from '@/data/schemas/decks';
import {
  deleteManualNote,
  draftOf,
  sameDraft,
  validateDraft,
  type DraftError,
  type NoteDraft,
  type NoteKind,
  isFromOutline,
} from '@/data/usecases/manualDecks';
import { checkCardQuality } from '@/engines/cardQuality';
import { buildDuplicateIndex, findDuplicates } from '@/engines/duplicates';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import type { ReadySession } from '../shared/RequireSession';
import { UnsavedChangesAlert } from '../shared/UnsavedChangesAlert';
import { useDebouncedValue } from '../shared/useDebouncedValue';
import { CardQualityHints } from './CardQualityHints';
import { followedDeckIds } from './followed';
import { FormatLossNotice } from './FormatLossNotice';
import { emptyDraft } from './noteDraft';
import { NoteDraftFields } from './NoteDraftFields';

/** Pausa tras teclear antes de revisar la tarjeta, para no anunciar cada letra al lector de pantalla */
const HINTS_DELAY_MS = 500;

/** Primeras palabras de una tarjeta, para nombrar sus botones */
function previewOf(note: Note): string {
  const text = htmlToText(note.kind === 'cloze' ? note.text : note.front).replace(/\s+/g, ' ');
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export function DeckEditorDialog({
  session,
  deck,
  initialNoteId,
  onClose,
}: {
  session: ReadySession;
  deck: Deck;
  /** Tarjeta que se abre ya lista para editar, por ejemplo una sanguijuela del repaso */
  initialNoteId?: string;
  onClose: () => void;
}) {
  const api = useDataApi();
  const text = t.decks.editor;
  const notes = useLiveData(
    async () => (await api.repos.notes.list()).filter((note) => note.deckId === deck.id),
    [api.repos, deck.id],
  );
  const cards = useLiveData(
    async () => (await api.repos.cards.list()).filter((card) => card.deckId === deck.id),
    [api.repos, deck.id],
  );
  // Los duplicados se buscan entre tus tarjetas y las de los mazos que sigues, no solo en este mazo
  const { isDemo } = session;
  const userId = session.user.id;
  const followedKey = session.settings.followedDecks.join(',');
  const everyNote = useLiveData(async () => {
    const [decks, all] = await Promise.all([api.repos.decks.list(), api.repos.notes.list()]);
    const followed = followedDeckIds(
      {
        isDemo,
        user: { id: userId },
        settings: { followedDecks: followedKey === '' ? [] : followedKey.split(',') },
      },
      decks,
    );
    return all.filter((note) => followed.has(note.deckId));
  }, [api.repos, isDemo, userId, followedKey]);
  const duplicateIndex = useMemo(
    () => (everyNote ? buildDuplicateIndex(everyNote) : null),
    [everyNote],
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NoteDraft>(emptyDraft('basic'));
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  // Lo que se quiso hacer con cambios sin guardar. Cerrar el editor o abrir otra tarjeta. Espera el sí del alumno
  const [pending, setPending] = useState<{ close: true } | { noteId: string } | null>(null);
  // La tarjeta pedida se abre para editar en cuanto cargan las del mazo, una sola vez
  const [openedInitial, setOpenedInitial] = useState(initialNoteId === undefined);
  if (!openedInitial && notes !== undefined) {
    setOpenedInitial(true);
    const target = notes.find((note) => note.id === initialNoteId);
    // Las tarjetas de un apunte no se abren para editar aquí, se cambian en el apunte
    if (target && !isFromOutline(target)) {
      setEditingId(target.id);
      setDraft(draftOf(target));
    }
  }

  const cardsOf = (noteId: string) => (cards ?? []).filter((card) => card.noteId === noteId).length;

  // La tarjeta que se edita, como está guardada. Una nueva se compara contra el formulario vacío
  const editingNote = editingId ? notes?.find((note) => note.id === editingId) : undefined;
  const isBlank =
    draft.kind === 'cloze'
      ? draft.text === '' && draft.extra === ''
      : draft.front === '' && draft.back === '';
  const dirty = editingNote ? !sameDraft(draft, draftOf(editingNote)) : !isBlank;

  const edit = (note: Note) => {
    setEditingId(note.id);
    setDraft(draftOf(note));
    setError(null);
    setSaved(false);
  };
  const run = (action: { close: true } | { noteId: string }) => {
    if ('close' in action) {
      onClose();
      return;
    }
    const target = notes?.find((note) => note.id === action.noteId);
    if (target) edit(target);
  };
  /** Hace lo que se pidió, o pregunta antes si hay algo escrito y sin guardar */
  const guarded = (action: { close: true } | { noteId: string }) => {
    if (dirty) setPending(action);
    else run(action);
  };

  const startNew = (kind: NoteKind) => {
    setEditingId(null);
    setDraft(emptyDraft(kind));
    setError(null);
  };

  const submit = async () => {
    // Un doble toque no guarda dos veces la misma tarjeta
    if (saving) return;
    const problem = validateDraft(draft);
    setSaved(false);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await saveNoteAndSignals(api, session.user, {
        deckId: deck.id,
        draft,
        ...(editingId ? { noteId: editingId } : {}),
      });
      setError(null);
      setSaved(true);
      // Se queda en el mismo tipo para escribir la siguiente tarjeta seguida
      startNew(draft.kind);
    } catch {
      setError('save');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (noteId: string) => {
    try {
      await deleteManualNote(api, session.user, noteId);
      setConfirmingId(null);
      if (editingId === noteId) startNew(draft.kind);
    } catch {
      setError('save');
    }
  };

  // Al limpiar el formulario tras guardar los avisos se van de una vez y no esperan la pausa, si no
  // la tarjeta recién guardada saldría como duplicada de sí misma
  const pausedDraft = useDebouncedValue(draft, HINTS_DELAY_MS);
  const settledDraft = isBlank ? draft : pausedDraft;
  const issues = useMemo(() => checkCardQuality(settledDraft), [settledDraft]);
  const duplicates = useMemo(
    () =>
      duplicateIndex
        ? findDuplicates(settledDraft, duplicateIndex, editingId ? { excludeId: editingId } : {})
        : null,
    [duplicateIndex, settledDraft, editingId],
  );

  const errorText = error === null ? null : error === 'save' ? text.saveError : text.errors[error];
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        // El fondo, Escape y la X pasan por aquí
        if (!open) guarded({ close: true });
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" />
        <Dialog.Content className="animate-rise fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl border border-line bg-surface p-4 shadow-raised sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-xl font-extrabold">
                {text.title(deck.name)}
              </Dialog.Title>
              <Dialog.Description className="text-sm text-fg-muted">
                {text.description}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="flex size-touch shrink-0 items-center justify-center rounded-full hover:bg-muted"
              aria-label={text.close}
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>

          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <NoteDraftFields
              draft={draft}
              onChange={setDraft}
              onKindChange={() => {
                setError(null);
              }}
            />
            <CardQualityHints issues={issues} duplicates={duplicates} />
            {editingNote ? <FormatLossNotice note={editingNote} /> : null}

            {errorText ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {errorText}
              </p>
            ) : null}
            {saved && error === null ? (
              <p role="status" className="text-sm font-medium text-success">
                {text.saved}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>
                {editingId ? text.saveChanges : text.save}
              </Button>
              {editingId ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    startNew(draft.kind);
                  }}
                >
                  {text.cancel}
                </Button>
              ) : null}
            </div>
          </form>

          <section aria-labelledby="tarjetas-del-mazo" className="flex flex-col gap-2">
            <h3 id="tarjetas-del-mazo" className="font-semibold">
              {text.listTitle(notes?.length ?? 0)}
            </h3>
            {notes === undefined || notes.length > 0 ? null : (
              <p className="text-sm text-fg-muted">{text.empty}</p>
            )}
            <ul className="flex flex-col gap-2">
              {(notes ?? []).map((note) => {
                const preview = previewOf(note);
                return (
                  <li
                    key={note.id}
                    className={cn(
                      'flex flex-wrap items-center gap-2 rounded-md border border-line p-2',
                      editingId === note.id && 'border-indicator bg-primary-soft',
                    )}
                  >
                    <span className="min-w-0 flex-1 text-sm">
                      {preview}
                      <span className="ml-2 text-xs text-fg-muted">
                        {text.cards(cardsOf(note.id))}
                      </span>
                    </span>
                    {isFromOutline(note) ? (
                      <>
                        <span className="w-full text-xs text-fg-muted">
                          {t.outlines.fromOutline.note}
                        </span>
                        <Button asChild size="sm" variant="secondary">
                          <Link
                            to={`${screenPath('outlines')}?apunte=${encodeURIComponent(note.outlineId)}`}
                          >
                            {t.outlines.fromOutline.open}
                          </Link>
                        </Button>
                      </>
                    ) : confirmingId === note.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            void remove(note.id);
                          }}
                        >
                          {t.decks.confirmDeleteYes}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setConfirmingId(null);
                          }}
                        >
                          {t.decks.confirmDeleteNo}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={text.editNote(preview)}
                          onClick={() => {
                            guarded({ noteId: note.id });
                          }}
                        >
                          <Pencil aria-hidden />
                          {text.edit}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={text.deleteNote(preview)}
                          onClick={() => {
                            setConfirmingId(note.id);
                          }}
                        >
                          <Trash2 aria-hidden />
                          {text.delete}
                        </Button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          <UnsavedChangesAlert
            open={pending !== null}
            text={text.unsaved}
            onStay={() => {
              setPending(null);
            }}
            onLeave={() => {
              const action = pending;
              setPending(null);
              if (action) run(action);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
