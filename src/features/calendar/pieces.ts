// Lo que el mes, la semana, la agenda y Mi día saben hacer con una fecha en el calendario nuevo
import type { DateSpan } from '@/engines/agenda';
import type { CalendarDateKind, DateColor } from '@/data/schemas/studentDates';
import type { SubjectTone } from '@/ui/tones';
import type { DateMark } from './dateMarks';

/** La fecha nueva mientras se escribe, punteada en su lugar */
export interface DraftPiece extends DateSpan {
  title: string;
  tone: SubjectTone;
  kind: CalendarDateKind;
}

/** Cuántos renglones usa el título de una fecha en el mes y en todo el día. Sola en su día tiene tres. Con otras, dos */
export type PieceLines = 2 | 3;
export const linesFor = (pieces: number): PieceLines => (pieces > 1 ? 2 : 3);

export interface PieceActions {
  /** Ahora se puede guardar. Sin conexión las fechas se abren y no se mueven */
  editable: boolean;
  /** Abre el detalle junto a lo que se tocó */
  open: (mark: DateMark, element: Element) => void;
  /** Abre el alta rápida con ese día y esa hora */
  add: (span: DateSpan, element: Element) => void;
  move: (mark: DateMark, span: DateSpan) => void;
  paint: (mark: DateMark, color: DateColor | null) => void;
  /** element es lo que tenía el menú abierto, para que al cerrar la edición el foco regrese ahí */
  edit: (mark: DateMark, element: Element | null) => void;
  toggleDone: (mark: DateMark) => void;
  remove: (mark: DateMark) => void;
}
