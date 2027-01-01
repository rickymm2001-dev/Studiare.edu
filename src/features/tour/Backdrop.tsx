import { cn } from '@/ui/cn';
import type { Rect } from './placement';

// ===================================================================== Fondo

/**
 * Los cuatro rectángulos que oscurecen todo menos el elemento, y el borde que lo resalta. Sin elemento es
 * un solo rectángulo. Decorativo, sin nada que se pueda enfocar
 */
export function Backdrop({ hole }: { hole: Rect | null }) {
  const dim = 'absolute bg-black/50';
  if (hole === null) return <div className={cn(dim, 'inset-0')} />;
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
