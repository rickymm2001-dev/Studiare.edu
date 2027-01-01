// El color de cada calificación en la sesión y en el cierre de pregrado. Va siempre con su nombre escrito. En oscuro los
// cuatro fondos son claros, así que el texto toma el color de la superficie
import type { FsrsRating } from '@/engines/fsrs';

export const RATING_TONE: Record<FsrsRating, { solid: string; fill: string }> = {
  again: { solid: 'bg-danger text-danger-fg', fill: 'bg-danger' },
  hard: { solid: 'bg-warning text-surface', fill: 'bg-warning' },
  good: { solid: 'bg-success text-surface', fill: 'bg-success' },
  easy: { solid: 'bg-primary-ink text-surface', fill: 'bg-primary-ink' },
};
