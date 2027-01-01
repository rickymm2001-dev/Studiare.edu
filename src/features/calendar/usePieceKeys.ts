// Las fechas del mes y de la semana con el teclado. Alt y flechas las mueve, que es la otra manera de arrastrarlas, y Supr las
// borra. El foco se va con la fecha a su lugar nuevo y, si se borró, al día donde estaba
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { nudgeSpan } from '@/engines/agenda';
import type { DateMark } from './dateMarks';
import type { PieceActions } from './pieces';

/** Para aria-keyshortcuts */
export const PIECE_KEYS = 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Delete';

export const isDelete = (event: KeyboardEvent): boolean =>
  event.key === 'Delete' && !event.altKey && !event.ctrlKey && !event.metaKey;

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
  /** La fecha que se movió con el teclado, o el día donde se borró una. Deja de seguirse en cuanto el foco va a otra cosa */
  const followed = useRef<{ piece: string | null; day: string } | null>(null);
  useEffect(() => {
    const forget = () => {
      followed.current = null;
    };
    window.addEventListener('pointerdown', forget, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', forget, { capture: true });
    };
  }, []);
  // Corre en cada pintada. Al cambiar de día el botón es otro, y si la base no acepta el cambio regresa al de antes
  useEffect(() => {
    const target = followed.current;
    const box = root.current;
    if (target === null || box === null) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body && box.contains(active)) {
      const own = (active as HTMLElement).dataset;
      if (own.piece !== target.piece && own.day !== target.day) followed.current = null;
      return;
    }
    if (active !== null && active !== document.body && active.closest('[role="menu"]') === null) {
      followed.current = null;
      return;
    }
    const day = box.querySelector<HTMLElement>(`[data-day="${target.day}"]`);
    // Si ya no cabe entre las del día, el foco va al día
    const piece =
      target.piece === null
        ? null
        : box.querySelector<HTMLElement>(`[data-piece="${target.piece}"]`);
    (piece ?? day)?.focus();
  });
  const removePiece = (mark: DateMark) => {
    followed.current = { piece: null, day: mark.day };
    actions?.remove(mark);
  };
  return {
    removePiece,
    onPieceKey: (event) => {
      const id = (event.target as HTMLElement).dataset.piece;
      if (id === undefined || !actions) return false;
      const mark = marks.find((item) => item.id === id);
      if (!mark || !actions.editable) return true;
      if (isDelete(event)) {
        event.preventDefault();
        removePiece(mark);
        return true;
      }
      if (!event.altKey) return true;
      const span = nudgeSpan(mark.date, event.key, byHour);
      if (span === null) return true;
      // Alt y flecha izquierda es Atrás en el navegador
      event.preventDefault();
      followed.current = { piece: id, day: span.day };
      actions.move(mark, span);
      return true;
    },
  };
}
