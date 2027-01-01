// Lo que dice un mazo de lo que toca hoy, igual en su renglón y en su hoja
import type { DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import type { HubNode } from './hubModel';

const text = studyHubText.decks;

/** Lo que va debajo del nombre. state es el de sus mazos, o nada si tiene en varios estados */
export function statusOf(node: HubNode, state?: DeckState): string {
  if (node.total === 0) return text.none;
  if (state === 'paused') return text.held(node.total);
  if (node.due > 0) return text.due(node.due);
  // El límite de nuevas del día ya se gastó en otros mazos, pero este no está al día. En mantenimiento no se empiezan
  if (node.fresh > 0 && state !== 'maintenance') return text.waiting(node.fresh);
  return text.clear(node.total);
}
