// La palomita de instructor verificado, junto al nombre o sobre la foto. Quien la usa decide a quién le toca, aquí solo se
// pinta. Lleva su nombre para el lector de pantalla, porque dice algo que el color no dice
import { BadgeCheck } from 'lucide-react';
import { cn } from '@/ui/cn';

export function VerifiedBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0">
      <BadgeCheck
        aria-hidden
        strokeWidth={2}
        className={cn('size-4.5 fill-primary-ink stroke-surface', className)}
      />
    </span>
  );
}
