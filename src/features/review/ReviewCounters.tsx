// Los tres contadores del repaso (D-085, fila 8). Nuevas, por aprender y por repasar, con la
// que cuenta la tarjeta de ahora resaltada. Cada uno lleva su ícono y su nombre, nunca solo el color.
import type { CounterKind, DailyCounters } from '@/engines/counters';
import { t } from '@/i18n/es-MX';
import { formatCount } from '@/i18n/plural';
import { cn } from '@/ui/cn';
import { CARD_KINDS } from './cardKinds';

export function ReviewCounters({
  counters,
  current,
  label = t.review.counters.label,
  className,
}: {
  counters: DailyCounters;
  /** A cuál cuenta la tarjeta que se está viendo. null si no hay ninguna */
  current: CounterKind | null;
  /** Qué cuentan los números, para el lector de pantalla */
  label?: string;
  className?: string;
}) {
  return (
    <ul aria-label={label} className={cn('flex flex-col', className)}>
      {CARD_KINDS.map(({ key: kind, icon: Icon, ink }) => (
        <li
          key={kind}
          aria-current={current === kind ? 'true' : undefined}
          className={cn(
            'flex min-h-8 items-center gap-2 rounded-sm px-2 text-sm',
            current === kind && 'bg-muted font-semibold',
          )}
        >
          <Icon aria-hidden className={cn('size-4 shrink-0', ink)} />
          <span>{t.review.counters[kind]}</span>
          <strong className="ml-auto font-bold tabular-nums">{formatCount(counters[kind])}</strong>
        </li>
      ))}
    </ul>
  );
}
