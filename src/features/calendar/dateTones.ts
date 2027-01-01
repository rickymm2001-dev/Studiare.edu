// El color de una fecha en el Calendario y en Inicio. Es el tono de su materia o el que le puso el alumno. La que no tiene
// ninguno de los dos va en blanco con su orilla gris, porque en gris lleno se confundía con las que pintó de Grafito
import { SUBJECT_TONE_CLASSES, type SubjectTone } from '@/ui/tones';

export type DateTone = SubjectTone | 'plain';

export const DATE_TONE_CLASSES: Record<DateTone, (typeof SUBJECT_TONE_CLASSES)[SubjectTone]> = {
  ...SUBJECT_TONE_CLASSES,
  plain: {
    tile: 'bg-surface text-fg inset-ring inset-ring-line-strong',
    chip: 'bg-surface text-fg',
    solid: 'bg-line-strong',
    stroke: 'stroke-line-strong',
    border: 'border-line-strong',
  },
};

/** El círculo de un color en la paleta. Sin color es uno hueco */
export const swatchOf = (tone: DateTone): string =>
  tone === 'plain'
    ? 'bg-surface text-fg inset-ring-2 inset-ring-line-strong'
    : `${SUBJECT_TONE_CLASSES[tone].solid} text-surface`;
