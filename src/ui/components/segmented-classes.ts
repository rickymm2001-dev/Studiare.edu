// Clases de las pestañas y filtros excluyentes. Píldora gris con la opción activa en una ficha
// blanca con su borde, como en la maqueta de interiores. Viven aparte del componente para que las pestañas que son
// enlaces o usan role tab tomen la misma forma.
import { cn } from '@/ui/cn';
import { edgeFade } from './scrollEdges';

export const segmentedList = 'inline-flex max-w-full flex-wrap gap-1 rounded-full bg-muted p-1';

/** En el teléfono, una sola fila que se desliza de lado en lugar de partirse en dos renglones */
export const segmentedScroll = cn(
  edgeFade,
  'max-sm:relative max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:scroll-px-7 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0 max-sm:[&>*]:px-3',
);

const item =
  'flex min-h-10 items-center justify-center rounded-full border border-transparent px-4 text-sm font-semibold press';

// El contorno fuerte se queda para el foco. En oscuro la ficha se separa por su fondo
const active = 'border-line bg-surface text-heading shadow-card dark:bg-primary-soft-hover';
const inactive = 'text-fg-muted hover:text-fg';

export function segmentedItem(isActive: boolean, className?: string) {
  return cn(item, isActive ? active : inactive, className);
}

/** Para las pestañas de Radix, que marcan la activa con data-state en lugar de una prop */
export const segmentedTabItem = cn(
  item,
  'text-fg-muted',
  'data-[state=inactive]:hover:text-fg',
  'data-[state=active]:border-line data-[state=active]:bg-surface data-[state=active]:text-heading data-[state=active]:shadow-card dark:data-[state=active]:bg-primary-soft-hover',
);
