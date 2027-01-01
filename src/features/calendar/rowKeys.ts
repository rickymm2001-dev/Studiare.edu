// Supr en el renglón de una fecha, en la agenda y en Mi día. La borra y deja el foco en el renglón que sigue, como en el mes y
// en la semana, que lo dejan en el día
import type { KeyboardEvent } from 'react';
import type { DateMark } from './dateMarks';
import { rescueFocus } from './panelAnchor';
import type { PieceActions } from './pieces';
import { isDelete } from './usePieceKeys';

/** Para aria-keyshortcuts */
export const ROW_KEYS = 'Delete';

export function removeFromRow(
  event: KeyboardEvent<HTMLElement>,
  mark: DateMark,
  actions: PieceActions,
): void {
  if (!isDelete(event) || !actions.editable) return;
  event.preventDefault();
  const own = event.currentTarget;
  const rows = [...(own.closest('section')?.querySelectorAll<HTMLElement>('[data-entry]') ?? [])];
  const at = rows.indexOf(own);
  const next = rows[at + 1] ?? rows[at - 1];
  actions.remove(mark);
  if (next) next.focus();
  else {
    own.blur();
    rescueFocus();
  }
}
