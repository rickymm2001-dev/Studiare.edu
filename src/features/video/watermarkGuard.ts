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
    if (hidden(point) || point.textContent.trim() === '') return false;
  }
  // Con tamaño real (en el navegador y no en pruebas sin diseño), la capa cubre casi todo el contenedor
  const box = container.getBoundingClientRect();
  if (box.width > 0 && box.height > 0) {
    const layer = overlay.getBoundingClientRect();
    if (layer.width < box.width * 0.8 || layer.height < box.height * 0.8) return false;
  }
  return true;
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
