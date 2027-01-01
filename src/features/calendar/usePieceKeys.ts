// Las fechas del mes y de la semana con el teclado. Alt y flechas las mueve, que es la otra manera de arrastrarlas, y Supr las
// borra. El foco se va con la fecha a su lugar nuevo y, si se borró, al día donde estaba
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { nudgeSpan } from '@/engines/agenda';
import type { DateMark } from './dateMarks';
import type { PieceActions } from './pieces';

/** Para aria-keyshortcuts */
export const PIECE_KEYS = 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Delete';

export function usePieceKeys({
  root,
  marks,
  actions,
  byHour,
}: {
  root: RefObject<HTMLElement | null>;
  marks: readonly DateMark[];
  actions: PieceActions | null;
  /** En la semana, arriba y abajo cambian la hora */
  byHour: boolean;
}): {
  /** true si la tecla era de una fecha */
  onPieceKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** Borra y deja el foco en su día */
  removePiece: (mark: DateMark) => void;
} {
  const wanted = useRef<string | null>(null);
  // Corre en cada pintada, porque la fecha aparece en su lugar nuevo cuando la pantalla vuelve con los datos cambiados
  useEffect(() => {
    if (wanted.current === null) return;
    const target = root.current?.querySelector<HTMLElement>(wanted.current);
    if (!target) return;
    wanted.current = null;
    target.focus();
  });
  const removePiece = (mark: DateMark) => {
    wanted.current = `[data-day="${mark.day}"]`;
    actions?.remove(mark);
  };
  return {
    removePiece,
    onPieceKey: (event) => {
      const id = (event.target as HTMLElement).dataset.piece;
      if (id === undefined || !actions) return false;
      const mark = marks.find((item) => item.id === id);
      if (!mark || !actions.editable) return true;
      if (event.key === 'Delete' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        removePiece(mark);
        return true;
      }
      if (!event.altKey) return true;
      const span = nudgeSpan(mark.date, event.key, byHour);
      if (span === null) return true;
      // Alt y flecha izquierda es Atrás en el navegador
      event.preventDefault();
      wanted.current = `[data-piece="${id}"]`;
      actions.move(mark, span);
      return true;
    },
  };
}
