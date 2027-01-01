// Editar la tarjeta sin salir de la sesión, en su mismo lugar. Solo cambia el texto. El tipo de tarjeta y el mazo se cambian
// en el editor de tarjeta. Escape cancela, y si hay algo escrito pregunta antes. Guardar pasa por el mismo caso de uso que
// los demás editores, así una tarjeta que deja de existir, como un hueco que se borró, sale de la sesión
import { useEffect, useId, useRef, useState } from 'react';
import { useDataApi } from '@/data/context';
import type { Note } from '@/data/schemas/decks';
import { saveNoteAndSignals } from '@/data/usecases/aiCards';
import {
  draftOf,
  FIELD_MAX,
  sameDraft,
  validateDraft,
  type DraftError,
  type NoteDraft,
} from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { FormatLossNotice } from '../../decks/FormatLossNotice';
import type { ReadySession } from '../../shared/RequireSession';
import { UnsavedChangesAlert } from '../../shared/UnsavedChangesAlert';
import { UnsavedChangesGuard } from '../../shared/UnsavedChangesGuard';

const text = t.decks.editor;

function Field({
  label,
  hint,
  value,
  autoFocus = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    const field = ref.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }, [autoFocus]);
  return (
    <div className="flex flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold">
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        value={value}
        maxLength={FIELD_MAX}
        aria-describedby={hint ? `${id}-ayuda` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="min-h-24 w-full flex-1 resize-none rounded-md border border-line-strong bg-surface p-3 text-xl leading-relaxed"
      />
      {hint ? (
        <p id={`${id}-ayuda`} className="text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function InlineCardEditor({
  session,
  note,
  onSaved,
  onCancel,
}: {
  session: ReadySession;
  note: Note;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const api = useDataApi();
  const [original] = useState(() => draftOf(note));
  const [draft, setDraft] = useState<NoteDraft>(original);
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const dirty = !sameDraft(draft, original);

  const save = async () => {
    if (saving) return;
    if (!dirty) {
      onCancel();
      return;
    }
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await saveNoteAndSignals(api, session.user, {
        deckId: note.deckId,
        draft,
        noteId: note.id,
      });
      await onSaved();
    } catch {
      setError('save');
      setSaving(false);
    }
  };

  const change = (next: NoteDraft) => {
    setDraft(next);
    setError(null);
  };

  return (
    <>
      <form
        aria-label={reviewStudyText.session.editing}
        className="flex flex-1 flex-col gap-4 pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (dirty) setAsking(true);
            else onCancel();
          } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void save();
          }
        }}
      >
        {draft.kind === 'cloze' ? (
          <>
            <Field
              autoFocus
              label={text.text}
              value={draft.text}
              onChange={(value) => {
                change({ ...draft, text: value });
              }}
            />
            <Field
              label={text.extra}
              value={draft.extra}
              onChange={(value) => {
                change({ ...draft, extra: value });
              }}
            />
          </>
        ) : (
          <>
            <Field
              autoFocus
              label={draft.kind === 'basic' ? text.front : text.reverseFront}
              value={draft.front}
              onChange={(value) => {
                change({ ...draft, front: value });
              }}
            />
            <Field
              label={draft.kind === 'basic' ? text.back : text.reverseBack}
              value={draft.back}
              onChange={(value) => {
                change({ ...draft, back: value });
              }}
            />
          </>
        )}
        <FormatLossNotice note={note} />
        {error ? (
          <p role="alert" className="text-base font-semibold text-danger">
            {error === 'save' ? text.saveError : text.errors[error]}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="light" onClick={onCancel}>
            {text.cancel}
          </Button>
          <Button type="submit" disabled={saving} aria-keyshortcuts="Control+Enter">
            {text.saveChanges}
          </Button>
        </div>
      </form>
      {/* Fuera del formulario, para que Escape en un aviso no llegue a sus teclas y abra otro */}
      <UnsavedChangesGuard dirty={dirty && !saving} text={text.unsaved} />
      <UnsavedChangesAlert
        open={asking}
        text={text.unsaved}
        onStay={() => {
          setAsking(false);
        }}
        onLeave={onCancel}
      />
    </>
  );
}
