// El botón de tres puntos que abre un menú. Mientras algo se guarda sigue en la página con aria-disabled y no abre, en vez de
// apagarse. Apagado perdería el foco que el menú le acaba de regresar, y quien usa teclado volvería al inicio
import { Ellipsis } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/ui/cn';

export function MoreButton({
  label,
  busy,
  className,
  onPointerDown,
  onKeyDown,
  ...props
}: Omit<ComponentProps<'button'>, 'children' | 'disabled'> & { label: string; busy: boolean }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      aria-disabled={busy ? true : undefined}
      // El menú se abre con estos dos, así que sin ellos el botón no hace nada
      onPointerDown={busy ? undefined : onPointerDown}
      onKeyDown={busy ? undefined : onKeyDown}
      className={cn(
        'grid size-touch cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg aria-disabled:cursor-default aria-disabled:opacity-60 data-[state=open]:bg-muted sm:size-8',
        className,
      )}
    >
      <Ellipsis aria-hidden className="size-4" />
    </button>
  );
}
