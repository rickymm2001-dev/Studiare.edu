// Vigilancia de la marca de agua (C1, 4.1 del plan de pregrado). La marca es una capa de la página, y quien abre las
// herramientas del navegador puede borrarla o esconderla. Esto no lo impide, pero lo detecta. Si la capa falta,
// tiene menos de tres puntos o alguno de sus contenedores está escondido, quien la usa detiene el video. No es
// infalible (la investigación previa lo dice igual) y no sustituye a la marca. Solo sube el costo de quitarla
import { useEffect, type RefObject } from 'react';

/** Si la capa de la marca está completa y a la vista dentro del contenedor */
export function watermarkIntact(container: HTMLElement): boolean {
  const overlay = container.querySelector<HTMLElement>('[data-watermark]');
  if (!overlay) return false;
  const points = overlay.querySelectorAll<HTMLElement>('[data-watermark-point]');
  if (points.length < 3) return false;
  // La capa y cada punto, y todo lo que hay entre ellos y el contenedor, a la vista
  const hidden = (start: HTMLElement) => {
    for (
      let node: HTMLElement | null = start;
      node && node !== container.parentElement;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05)
        return true;
      if (node === container) break;
    }
    return false;
  };
  if (hidden(overlay)) return false;
  for (const point of points) {
    if (hidden(point) || point.textContent.trim() === '' || pointCamouflaged(point)) return false;
  }
  // El marco del video no puede quedar por encima de la capa de la marca
  const frame = container.querySelector<HTMLElement>('iframe');
  if (frame && stackOrder(frame) >= stackOrder(overlay)) return false;
  // Con tamaño real (en el navegador y no en pruebas sin diseño), la capa cubre casi todo el contenedor
  const box = container.getBoundingClientRect();
  if (box.width > 0 && box.height > 0) {
    const layer = overlay.getBoundingClientRect();
    if (layer.width < box.width * 0.8 || layer.height < box.height * 0.8) return false;
  }
  return true;
}

/** Número del z-index de un elemento. auto cuenta como 0 */
function stackOrder(element: HTMLElement): number {
  const value = Number.parseInt(getComputedStyle(element).zIndex, 10);
  return Number.isNaN(value) ? 0 : value;
}

/** Alfa de un color rgb o rgba. Un color que no se entiende cuenta como visible */
function colorAlpha(color: string): number {
  if (color === 'transparent') return 0;
  const match = /^rgba?\(([^)]*)\)$/.exec(color.trim());
  if (!match) return 1;
  const parts = (match[1] ?? '').split(/[\s,/]+/).filter((part) => part !== '');
  if (parts.length < 4) return 1;
  const raw = parts[3] ?? '1';
  const value = raw.endsWith('%') ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw);
  return Number.isNaN(value) ? 1 : value;
}

/** Un punto que existe y se ve en el DOM pero que no se ve en pantalla. Texto transparente, achicado o recortado */
function pointCamouflaged(point: HTMLElement): boolean {
  const style = getComputedStyle(point);
  if (colorAlpha(style.color) <= 0) return true;
  if (style.clipPath !== '' && style.clipPath !== 'none') return true;
  const transform = style.transform;
  if (transform !== '' && transform !== 'none') {
    const matrix = /^matrix\(([^)]*)\)$/.exec(transform);
    if (matrix) {
      const [a = 1, b = 0, c = 0, d = 1] = (matrix[1] ?? '')
        .split(',')
        .map((n) => Number.parseFloat(n));
      // Sin área, o achicado a casi nada
      if (Math.abs(a * d - b * c) < 0.1) return true;
    } else if (transform.includes('scale')) {
      return true;
    }
  }
  return false;
}

export const GUARD_INTERVAL_MS = 2000;

/** Revisa la marca cada par de segundos y cuando el contenedor cambia por dentro. Llama a onTamper si no está */
export function useWatermarkGuard(
  container: RefObject<HTMLElement | null>,
  enabled: boolean,
  onTamper: () => void,
  intervalMs: number = GUARD_INTERVAL_MS,
): void {
  useEffect(() => {
    const element = container.current;
    if (!enabled || !element) return;
    let fired = false;
    const check = () => {
      if (fired) return;
      if (!watermarkIntact(element)) {
        fired = true;
        onTamper();
      }
    };
    const timer = setInterval(check, intervalMs);
    // Quitar la capa del DOM se nota al instante, sin esperar al reloj
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.removedNodes.length > 0 || record.type === 'attributes'))
        check();
    });
    observer.observe(element, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    });
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [container, enabled, intervalMs, onTamper]);
}
