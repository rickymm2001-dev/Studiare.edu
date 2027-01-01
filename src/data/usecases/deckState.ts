// Cambiar el estado de uno o varios mazos. Se guarda como evento, porque el mazo puede ser de un curso o precargado y su
// registro no es del alumno. Regresarlo a como estaba es otro evento, nunca se edita el anterior
import { inBatches } from '@/engines/suspension';
import type { DeckState } from '@/engines/deckState';
import type { DataApi } from '../context';
import { createEvent } from '../events/createEvent';
import type { User } from '../schemas/people';

/** Guarda el estado nuevo. Con reviewEventsV2 apagada recordEvent lo rechaza */
export async function changeDeckState(
  api: Pick<DataApi, 'recordEvent'>,
  user: Pick<User, 'id' | 'timeZone'>,
  deckIds: readonly string[],
  state: DeckState,
): Promise<void> {
  for (const batch of inBatches([...new Set(deckIds)])) {
    await api.recordEvent(
      createEvent(
        'deck_state_changed',
        { deckIds: batch, state },
        { userId: user.id, tz: user.timeZone },
      ),
    );
  }
}
