// Las acciones de un renglón de tabla, como texto azul sin borde (láminas de Ricardo). En el teléfono conservan el alto que
// pide el dedo. Lo que no se puede deshacer se confirma en el panel que abre, no aquí
import type { ComponentProps } from 'react';
import { cn } from '@/ui/cn';

export function RowAction({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-touch items-center font-semibold whitespace-nowrap text-primary-ink hover:underline disabled:opacity-50 sm:min-h-6',
        className,
      )}
      {...props}
    />
  );
}

/** En fila en el teléfono. En la computadora también, o una bajo otra cuando la columna es angosta */
export function RowActions({
  stacked = false,
  children,
}: { stacked?: boolean } & ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-wrap gap-x-6', stacked && 'sm:flex-col sm:items-start sm:gap-x-0')}
    >
      {children}
    </div>
  );
}
