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

export interface PieceActions {
  /** Ahora se puede guardar. Sin conexión las fechas se abren y no se mueven */
  editable: boolean;
  /** Abre el detalle junto a lo que se tocó */
  open: (mark: DateMark, element: Element) => void;
  /** Abre el alta rápida con ese día y esa hora */
  add: (span: DateSpan, element: Element) => void;
  move: (mark: DateMark, span: DateSpan) => void;
  paint: (mark: DateMark, color: DateColor | null) => void;
  edit: (mark: DateMark) => void;
  toggleDone: (mark: DateMark) => void;
  remove: (mark: DateMark) => void;
}
