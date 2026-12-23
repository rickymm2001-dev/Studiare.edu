// El ícono y los colores de cada calificación, iguales en los botones y en el cierre de la sesión. Cada una va siempre
// con su nombre escrito, nunca solo con el color
import { Check, CheckCheck, RotateCcw, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { FsrsRating } from '@/engines/fsrs';

export const RATING_STYLE: Record<
  FsrsRating,
  { icon: LucideIcon; ink: string; button: string; fill: string }
> = {
  again: {
    icon: RotateCcw,
    ink: 'text-danger',
    button: 'border-danger/50 bg-danger-soft hover:border-danger',
    fill: 'bg-danger',
  },
  hard: {
    icon: TriangleAlert,
    ink: 'text-warning',
    button: 'border-warning/50 bg-warning-soft hover:border-warning',
    fill: 'bg-warning',
  },
  good: {
    icon: Check,
    ink: 'text-primary-ink',
    button: 'border-primary bg-primary text-primary-fg hover:bg-primary-hover',
    fill: 'bg-indicator',
  },
  easy: {
    icon: CheckCheck,
    ink: 'text-success',
    button: 'border-success/50 bg-success-soft hover:border-success',
    fill: 'bg-success',
  },
};
