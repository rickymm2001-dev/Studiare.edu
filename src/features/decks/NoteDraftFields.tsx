// Los campos de una tarjeta a mano, compartidos por el editor del mazo y por el panel de Tarjetas de la clase. El
// tipo se elige con un grupo de radios que toma la forma de pestañas, y cambiar de tipo conserva lo escrito. Solo
// pinta los campos. Guardar, validar y los avisos de calidad son de quien lo usa
import { useId } from 'react';
import { cardOrdinals, convertDraft, type NoteDraft, type NoteKind } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { NOTE_KINDS } from './noteDraft';
import { TextAreaField } from '@/ui/components/field';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';

export function NoteDraftFields({
  draft,
  onChange,
  onKindChange,
  kinds = NOTE_KINDS,
}: {
  draft: NoteDraft;
  onChange: (draft: NoteDraft) => void;
  /** Se avisa después de cambiar de tipo, por ejemplo para limpiar un error */
  onKindChange?: () => void;
  /** Los tipos que se ofrecen. Por omisión los tres */
  kinds?: readonly NoteKind[];
}) {
  const kindHelpId = useId();
  const groupName = useId();
  const text = t.decks.editor;
  // La cuenta de cartas avisa lo que no es obvio, los huecos de una cloze y las dos de una inversa
  const cardCount = draft.kind === 'basic' ? 0 : cardOrdinals(draft).length;
  const kindLabels: Record<NoteKind, string> = {
    basic: text.basic,
    basic_reverse: text.basicReverse,
    cloze: text.cloze,
  };

  return (
    <>
      {/* Elegir un tipo excluye a los otros, así que toma la forma de las pestañas y los
          filtros excluyentes (H01 de la revisión de B2) y sigue siendo un grupo de radios */}
      <fieldset aria-describedby={kindHelpId}>
        <legend className="mb-1 font-medium">{text.kind}</legend>
        <div className={segmentedList}>
          {kinds.map((kind) => (
            <label
              key={kind}
              className={segmentedItem(
                draft.kind === kind,
                'grow cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
              )}
            >
              <input
                type="radio"
                name={groupName}
                className="sr-only"
                checked={draft.kind === kind}
                // Cambiar de tipo conserva lo escrito, como Cambiar tipo de nota en Anki
                onChange={() => {
                  onChange(convertDraft(draft, kind));
                  onKindChange?.();
                }}
              />
              {kindLabels[kind]}
            </label>
          ))}
        </div>
      </fieldset>
      <p id={kindHelpId} className="-mt-1 text-sm text-fg-muted">
        {text.kindHelp[draft.kind]}
      </p>

      {draft.kind === 'cloze' ? (
        <>
          <TextAreaField
            label={text.text}
            hint={text.clozeHint}
            value={draft.text}
            maxLength={3000}
            onChange={(event) => {
              onChange({ ...draft, text: event.target.value });
            }}
          />
          <TextAreaField
            label={text.extra}
            value={draft.extra}
            maxLength={3000}
            className="[&_textarea]:min-h-16"
            onChange={(event) => {
              onChange({ ...draft, extra: event.target.value });
            }}
          />
        </>
      ) : (
        <>
          <TextAreaField
            label={draft.kind === 'basic' ? text.front : text.reverseFront}
            value={draft.front}
            maxLength={3000}
            onChange={(event) => {
              onChange({ ...draft, front: event.target.value });
            }}
          />
          <TextAreaField
            label={draft.kind === 'basic' ? text.back : text.reverseBack}
            value={draft.back}
            maxLength={3000}
            onChange={(event) => {
              onChange({ ...draft, back: event.target.value });
            }}
          />
        </>
      )}
      {cardCount > 0 ? <p className="text-sm text-fg-muted">{text.cards(cardCount)}</p> : null}
    </>
  );
}
