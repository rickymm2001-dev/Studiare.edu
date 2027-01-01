// Aro de avance con su porcentaje al centro, para un curso o un mazo. Es un solo aro de RingChart con la medida de un
// renglón. El avance siempre va en cielo, no en el tono de la materia
import type { ReactNode } from 'react';
import { RingChart } from '@/ui/charts/ring-chart';

export function ProgressRing({
  percent,
  label,
  size = 56,
  children,
}: {
  /** De 0 a 100. Lo que se pase se recorta */
  percent: number;
  /** Lo que lee el lector de pantalla, por ejemplo Bioquímica, 40 % visto */
  label: string;
  size?: number;
  /** Lo que va al centro en lugar del porcentaje */
  children?: ReactNode;
}) {
  // Hacia abajo, así 99.6 no dice 100 cuando todavía falta algo
  const shown = Math.floor(Math.min(Math.max(percent, 0), 100));
  return (
    <RingChart
      size={size}
      thickness={Math.max(4, Math.round(size / 11))}
      label={label}
      rings={[{ value: percent, max: 100, strokeClass: 'stroke-indicator' }]}
    >
      <span aria-hidden className="text-sm font-bold whitespace-nowrap text-fg">
        {children ?? `${String(shown)} %`}
      </span>
    </RingChart>
  );
}
