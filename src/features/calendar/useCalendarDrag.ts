// Arrastrar en el calendario nuevo. Mueve una fecha a otro día o a otra hora, alarga una desde su orilla de abajo y dibuja un
// tramo en un día vacío. Solo con ratón o lápiz. Con el dedo, arrastrar recorre la pantalla, y ahí el día se cambia desde el
// detalle. Con el teclado es Alt y flechas. Escape cancela. Aquí solo está el puntero, a dónde cae cada cosa lo calcula
// src/engines/agenda.ts
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  blockOf,
  drawnSpan,
  dropSpan,
  resizeSpan,
  sameSpan,
  SNAP_MINUTES,
  snapMinutes,
  type DateSpan,
  type DropTarget,
} from '@/engines/agenda';

/** Menos que esto es un clic con la mano poco firme */
const THRESHOLD = 5;
/** Cerca de la orilla de la rejilla con horas, arrastrar la recorre */
const EDGE = 28;
const EDGE_STEP = 14;

export interface HourWindow {
  from: number;
  to: number;
}

export interface Drag {
  /** null mientras se dibuja un tramo nuevo */
  id: string | null;
  /** Cómo queda si se suelta ahora */
  span: DateSpan;
}

/**
 * El día, y la hora si la hay, debajo de un punto. Los lugares donde se suelta llevan data-drop con su día y data-drop-at con
 * hours en la rejilla con horas o allDay en el renglón de todo el día. null fuera de todos
 */
export function dropAt(
  root: HTMLElement,
  x: number,
  y: number,
  hours: HourWindow | null,
): DropTarget | null {
  const inside = (rect: DOMRect) =>
    x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
  for (const cell of root.querySelectorAll<HTMLElement>('[data-drop]')) {
    const rect = cell.getBoundingClientRect();
    const { drop: day, dropAt: at } = cell.dataset;
    if (day === undefined || !inside(rect)) continue;
    if (at === 'allDay') return { day, at: 'allDay' };
    if (at !== 'hours' || hours === null) return { day, at: 'keep' };
    // Lo recorrido queda debajo del encabezado y no se ve, así que ahí no se suelta
    const scroller = cell.closest('[data-scroller]');
    if (scroller && !inside(scroller.getBoundingClientRect())) continue;
    const minutes = ((y - rect.top) / rect.height) * (hours.to - hours.from) * 60;
    return { day, at: hours.from * 60 + minutes };
  }
  return null;
}

export function useCalendarDrag({
  root,
  enabled,
  hours = null,
  spanOf,
  onDrop,
  onDraw,
}: {
  root: RefObject<HTMLElement | null>;
  enabled: boolean;
  /** De qué hora a qué hora va la rejilla. null en el mes */
  hours?: HourWindow | null;
  spanOf: (id: string) => DateSpan | null;
  onDrop: (id: string, span: DateSpan) => void;
  /** Un tramo nuevo. Sin él no se dibuja */
  onDraw?: (span: DateSpan) => void;
}): { drag: Drag | null; onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void } {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const box = root.current;
    if (!enabled || !box || event.button !== 0 || event.pointerType === 'touch') return;
    // El menú de una fecha se pinta fuera, y lo que pasa en él también llega aquí
    if (stop.current !== null || !(event.target instanceof Element)) return;
    if (!box.contains(event.target)) return;
    const piece = event.target.closest<HTMLElement>('[data-piece]');
    const id = piece?.dataset.piece ?? null;
    const before = id === null ? null : spanOf(id);
    const resizing = event.target.closest('[data-resize]') !== null;
    const from = dropAt(box, event.clientX, event.clientY, hours);
    const start = { x: event.clientX, y: event.clientY };
    if (id === null) {
      // Solo se dibuja en un hueco de la rejilla con horas
      if (!onDraw || typeof from?.at !== 'number' || event.target.closest('button')) return;
    } else if (before === null) return;
    const block = before === null ? null : blockOf(before);
    // Se agarra de donde se tocó, así la fecha no brinca al empezar
    const grip = block && typeof from?.at === 'number' ? from.at - block.start : 0;

    let moved = false;
    let last: DateSpan | null = null;
    const spanAt = (x: number, y: number): DateSpan | null => {
      const to = dropAt(box, x, y, hours);
      if (to === null) return null;
      if (before === null) {
        return typeof from?.at === 'number' && typeof to.at === 'number'
          ? drawnSpan(from.day, from.at, to.at)
          : null;
      }
      if (resizing) {
        return typeof to.at === 'number'
          ? resizeSpan(before, Math.round(to.at / SNAP_MINUTES) * SNAP_MINUTES)
          : null;
      }
      return dropSpan(
        before,
        typeof to.at === 'number' ? { day: to.day, at: snapMinutes(to.at - grip) } : to,
      );
    };

    const onMove = (next: PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < THRESHOLD) return;
      moved = true;
      next.preventDefault();
      const scroller = box.querySelector<HTMLElement>('[data-scroller]');
      if (scroller) {
        const edge = scroller.getBoundingClientRect();
        if (next.clientY > edge.bottom - EDGE) scroller.scrollTop += EDGE_STEP;
        else if (next.clientY < edge.top + EDGE && next.clientY > edge.top) {
          scroller.scrollTop -= EDGE_STEP;
        }
      }
      const span = spanAt(next.clientX, next.clientY);
      // Fuera del calendario se queda donde estaba la última vez
      if (span === null || (last !== null && sameSpan(span, last))) return;
      last = span;
      setDrag({ id, span });
    };
    const finish = (commit: boolean) => {
      stop.current?.();
      if (!moved) return;
      // El clic que sigue a soltar no abre nada
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => {
        window.removeEventListener('click', swallow, { capture: true });
      }, 0);
      if (!commit || last === null) return;
      if (id === null) onDraw?.(last);
      else if (before !== null && !sameSpan(last, before)) onDrop(id, last);
    };
    const onUp = () => {
      finish(true);
    };
    const onCancel = () => {
      finish(false);
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !moved) return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, { capture: true });
    stop.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, { capture: true });
      stop.current = null;
      setDrag(null);
    };
  };

  return { drag, onPointerDown };
}
