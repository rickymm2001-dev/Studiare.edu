// Lo que comparten los globos de un capítulo, el de los pasos sobre el menú y el de las herramientas. Salir arriba,
// junto al contador, y la barra de tramos del avance
import { X } from 'lucide-react';
import { tourTexts } from '@/i18n/tour';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

/** Lo que se lee. Es lo único que se desplaza cuando no cabe */
export const TOUR_BODY = 'flex min-h-0 flex-col gap-3 overflow-y-auto p-4 pb-1 sm:px-5 sm:pt-5';

/** Los botones, siempre a la vista al pie */
export const TOUR_FOOTER = 'flex shrink-0 flex-col gap-3 px-4 pt-2 pb-4 sm:px-5 sm:pb-5';

export function LeaveButton({ onLeave }: { onLeave: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="-mt-2 -mr-2 shrink-0 text-fg-muted"
      aria-label={tourTexts.chapters.leave}
      title={tourTexts.chapters.leave}
      onClick={onLeave}
    >
      <X aria-hidden />
    </Button>
  );
}

/** Un tramo por paso. Es decorativa, porque el contador ya lo dice con palabras */
export function StepBar({ number, total }: { number: number; total: number }) {
  return (
    <div aria-hidden className="flex shrink-0 gap-1">
      {Array.from({ length: total }, (_, at) => (
        <span
          key={at}
          className={cn('h-1 flex-1 rounded-full', at < number ? 'bg-indicator' : 'bg-muted')}
        />
      ))}
    </div>
  );
}
