// El recorrido de lado de una barra de pestañas que no cabe (Tabs). Funciones puras, sin DOM, así se prueban sin
// navegador. La barra las usa para decir hacia qué lado quedan pestañas fuera de la vista y para traer a la vista la
// pestaña elegida

/** Los valores de data-overflow que la barra escribe. Quien pinta la pista los usa en su CSS, como lesson.css */
export const OVERFLOW_SIDES = ['start', 'end', 'both'] as const;

/** Hacia qué lado quedan pestañas fuera de la vista. null si caben todas */
export type TabsOverflow = (typeof OVERFLOW_SIDES)[number] | null;

/** Un pixel de tolerancia, porque con zoom el navegador redondea el desplazamiento y nunca llega justo al final */
const SLACK = 1;

/** Lo que se mide de la barra para saber si se recorre y hacia dónde */
export interface ScrollBox {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export function overflowOf({ scrollLeft, scrollWidth, clientWidth }: ScrollBox): TabsOverflow {
  const max = scrollWidth - clientWidth;
  if (max <= SLACK) return null;
  const start = scrollLeft > SLACK;
  const end = scrollLeft < max - SLACK;
  if (start && end) return 'both';
  if (start) return 'start';
  return end ? 'end' : null;
}

/** Orillas horizontales en pixeles de la ventana, como las da getBoundingClientRect */
export interface Edges {
  left: number;
  right: number;
}

/**
 * Cuánto hay que recorrer la barra para que la pestaña quede entera a la vista, con el margen que pide la barra a
 * cada lado (su scroll-padding, donde asoma la pestaña vecina). Negativo hacia el inicio, positivo
 * hacia el final y 0 si ya se ve. Si la pestaña no cabe con sus márgenes gana su inicio, para que se lea su nombre
 */
export function revealDelta(
  view: Edges,
  tab: Edges,
  margin: { start: number; end: number },
): number {
  const before = tab.left - (view.left + margin.start);
  if (before < 0) return before;
  const after = tab.right - (view.right - margin.end);
  return after > 0 ? Math.min(after, before) : 0;
}
