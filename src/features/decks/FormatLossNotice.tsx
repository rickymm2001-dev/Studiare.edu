// Aviso de lo que una tarjeta pierde si se edita. El editor es de texto simple, así que una tarjeta importada de Anki
// con negritas, listas, tablas o una imagen se queda sin ellas al guardar un cambio. Se ve mientras se edita, antes de
// guardar. Guardar sin cambiar el texto no la reescribe, así que entonces no pierde nada
import type { Note } from '@/data/schemas/decks';
import { formatLossOfNote } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';

export function FormatLossNotice({ note }: { note: Note }) {
  const loss = formatLossOfNote(note);
  if (!loss.format && !loss.image) return null;
  const text = t.decks.editor;
  return (
    <p className="text-sm text-warning">
      {loss.format ? text.formatLoss(loss.image) : text.imageLoss}
    </p>
  );
}
