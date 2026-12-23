// El ícono y el color de cada tipo de tarjeta, iguales en el resumen de hoy y en la sesión. El rojo, el ámbar y el
// verde no se usan aquí, porque en Repasar significan cómo calificaste
import { CalendarCheck, Repeat, SquarePlus, type LucideIcon } from 'lucide-react';
import type { CounterKind } from '@/engines/counters';

export const CARD_KINDS: readonly {
  key: CounterKind;
  icon: LucideIcon;
  /** Color del ícono */
  ink: string;
  /** Color de su tramo en la barra */
  fill: string;
}[] = [
  { key: 'new', icon: SquarePlus, ink: 'text-primary-ink', fill: 'bg-indicator' },
  { key: 'learning', icon: Repeat, ink: 'text-accent-ink', fill: 'bg-accent' },
  { key: 'review', icon: CalendarCheck, ink: 'text-heading', fill: 'bg-heading' },
];
