// Tarjeta base. Esquinas de 20 px y borde fino, quieta y sin sombra. Con tone cambia el tinte, crema para repasos,
// panel para análisis, salvia para Party y soft, en pastel plano, para la que resalta. navy queda solo para la rama
// del ENARM de Inicio y de la bienvenida. En pregrado ningún recuadro del contenido va en azul oscuro.
import type { ComponentProps } from 'react';
import { cn } from '@/ui/cn';
import { useCardNesting } from './cardNesting';

export type CardTone = 'surface' | 'cream' | 'panel' | 'sage' | 'soft' | 'navy';

const TONES: Record<CardTone, string> = {
  surface: 'border-line bg-surface',
  cream: 'border-line bg-cream',
  panel: 'border-line bg-panel',
  sage: 'border-line bg-sage',
  soft: 'border-transparent bg-primary-soft text-fg',
  navy: 'border-primary bg-primary text-primary-fg shadow-navy',
};

export function Card({
  className,
  tone = 'surface',
  lift = false,
  framed = false,
  ...props
}: ComponentProps<'section'> & {
  tone?: CardTone;
  /** true la sube al pasar el puntero, solo cuando la tarjeta entera se toca */
  lift?: boolean;
  /** true conserva el marco dentro de un panel de un tablero, para los renglones de una lista */
  framed?: boolean;
}) {
  const nesting = useCardNesting();
  // Dentro de un panel el marco ya está puesto. Una tarjeta dentro de otra solo agrega ruido
  if (nesting && !framed && tone === 'surface') {
    return (
      <section
        className={cn('border-t border-line pt-5 first:border-t-0 first:pt-0', className)}
        {...props}
      />
    );
  }
  return (
    <section
      className={cn(
        'animate-rise rounded-lg border p-5',
        TONES[tone],
        lift && 'card-lift',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mb-2 flex flex-col gap-0.5', className)} {...props} />;
}

/**
 * Título de la tarjeta. Es h2, salvo dentro de una sección de página que ya tiene su h2, como las de
 * Configuración o un panel de un tablero, donde va como h3 para que los títulos sigan su orden
 */
export function CardTitle({
  className,
  as,
  ...props
}: ComponentProps<'h2'> & { as?: 'h2' | 'h3' }) {
  const nesting = useCardNesting();
  const Heading = as ?? (nesting && !nesting.page ? 'h3' : 'h2');
  return <Heading className={cn('text-lg font-bold text-fg', className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm leading-relaxed text-fg-muted', className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-3', className)} {...props} />;
}
