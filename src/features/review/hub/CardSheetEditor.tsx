// Editar la tarjeta en su misma hoja, sin perder la búsqueda. Usa los campos y el caso de uso de los demás editores. Con
// algo escrito y sin guardar avisa a los resultados, que preguntan antes de cerrar la hoja o de abrir otra tarjeta
import { useEffect, useRef, useState } from 'react';
import { useDataApi } from '@/data/context';
import type { Note } from '@/data/schemas/decks';
import { saveNoteAndSignals } from '@/data/usecases/aiCards';
import {
  draftOf,
  sameDraft,
  validateDraft,
  type DraftError,
  type NoteDraft,
} from '@/data/usecases/manualDecks';
import { normalizeTags } from '@/engines/tagPath';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { showToast } from '@/ui/components/toastStore';
import { FormatLossNotice } from '../../decks/FormatLossNotice';
import { NoteDraftFields } from '../../decks/NoteDraftFields';
import type { ReadySession } from '../../shared/RequireSession';

const text = t.cardSearch.panel;

export function CardSheetEditor({
  session,
  note,
  onDirtyChange,
  onDone,
}: {
  session: ReadySession;
  note: Note;
  onDirtyChange: (dirty: boolean) => void;
  /** Guardó o canceló, y vuelve a leerse */
  onDone: () => void;
}) {
  const api = useDataApi();
  const [original] = useState(() => ({ draft: draftOf(note), tags: note.tags.join(' ') }));
  const [draft, setDraft] = useState<NoteDraft>(original.draft);
  const [tags, setTags] = useState(original.tags);
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.querySelector('textarea')?.focus();
  }, []);
  const dirty = !sameDraft(draft, original.draft) || tags !== original.tags;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(
    () => () => {
      onDirtyChange(false);
    },
    [onDirtyChange],
  );

  const save = async () => {
    if (saving) return;
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await saveNoteAndSignals(api, session.user, {
        deckId: note.deckId,
        noteId: note.id,
        draft,
        tags: normalizeTags(tags.split(/[\s,]+/)),
      });
      showToast({ text: text.saved });
      onDone();
    } catch {
      setError('save');
      setSaving(false);
    }
  };

  return (
    <form
      ref={formRef}
      aria-label={text.editTitle}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <NoteDraftFields
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          setError(null);
        }}
      />
      <TextField
        label={text.tagsLabel}
        hint={text.tagsHint}
        value={tags}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setTags(event.target.value);
        }}
      />
      <FormatLossNotice note={note} />
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error === 'save' ? text.saveError : t.decks.editor.errors[error]}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? text.saving : text.save}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}
