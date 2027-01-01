import { cn } from '@/ui/cn';
import type { Rect } from './placement';

// ===================================================================== Fondo

/**
 * Los cuatro rectángulos que oscurecen todo menos el elemento, y el borde que lo resalta. Sin elemento es
 * un solo rectángulo. Decorativo, sin nada que se pueda enfocar. Con radius lo oscuro es la sombra del mismo borde y
 * sigue sus esquinas, así no quedan puntas claras alrededor de una tarjeta redonda
 */
export function Backdrop({ hole, radius }: { hole: Rect | null; radius?: number }) {
  const dim = 'absolute bg-black/50';
  if (hole === null) return <div className={cn(dim, 'inset-0')} />;
  if (radius !== undefined) {
    return (
      <div
        data-tour-hole
        className="absolute border-2 border-indicator shadow-[0_0_0_200vmax_rgb(0_0_0/0.5)]"
        style={{ ...hole, borderRadius: radius }}
      />
    );
  }
  const top = Math.max(0, hole.top);
  const left = Math.max(0, hole.left);
  const bottom = Math.max(0, hole.top + hole.height);
  const right = Math.max(0, hole.left + hole.width);
  return (
    <>
      <div className={cn(dim, 'inset-x-0 top-0')} style={{ height: top }} />
      <div className={cn(dim, 'inset-x-0 bottom-0')} style={{ top: bottom }} />
      <div className={cn(dim, 'left-0')} style={{ top, height: bottom - top, width: left }} />
      <div className={cn(dim, 'right-0')} style={{ top, height: bottom - top, left: right }} />
      <div
        data-tour-hole
        className="absolute rounded-md border-2 border-indicator"
        style={{ top, left, width: right - left, height: bottom - top }}
      />
    </>
  );
}
