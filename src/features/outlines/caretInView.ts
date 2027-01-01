// Que el renglón donde escribes nunca quede detrás de la barra fija del editor, del menú de abajo ni del teclado. Lo que
// trae el editor de fábrica solo se desplaza cuando el cursor sale de la ventana, así que un cursor tapado por una barra
// contaba como visible. Aquí la franja que se ve va de la orilla de abajo de la barra a la orilla de arriba del menú o del
// teclado, medida en el momento
import type { EditorView } from '@tiptap/pm/view';

/** El id del menú de abajo. No se trae de BottomNav porque eso saca el menú del archivo principal y suma 10 KB a lo que
 * carga al inicio. Su prueba revisa que sea el mismo */
export const BOTTOM_NAV = 'menu-principal';

/** Aire mínimo entre el renglón y una orilla */
const GAP = 4;

export interface Band {
  top: number;
  bottom: number;
}

/**
 * Cuánto hay que desplazar para que el renglón quepa en la franja, dejando otro renglón de aire del lado por donde se
 * salía. Cero si ya se ve
 */
export function scrollToFit(line: Band, band: Band): number {
  const height = line.bottom - line.top;
  if (line.bottom + GAP > band.bottom) {
    // En una franja muy baja manda no pasarse de la orilla de arriba
    return Math.min(line.bottom + height - band.bottom, line.top - GAP - band.top);
  }
  if (line.top - GAP < band.top) return line.top - height - band.top;
  return 0;
}

/** La franja de la ventana donde se lee lo que escribes */
function visibleBand(toolbar: HTMLElement | null): Band {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  let bottom = top + (viewport?.height ?? window.innerHeight);
  const nav = document.getElementById(BOTTOM_NAV)?.getBoundingClientRect();
  // El menú de abajo solo cuenta si se ve. Con el teclado abierto queda detrás de él, y en computadora va a un lado
  if (nav && nav.height > 0 && nav.width >= window.innerWidth - 1 && nav.top > top) {
    bottom = Math.min(bottom, nav.top);
  }
  return { top: Math.max(top, toolbar?.getBoundingClientRect().bottom ?? top), bottom };
}

/** Si el editor vive en un panel con su propio desplazamiento, como el de la clase en computadora */
function hasOwnScroller(element: HTMLElement): boolean {
  for (
    let node = element.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return true;
  }
  return false;
}

/** Trae el cursor a la vista. Devuelve false si no le toca, y entonces lo hace el editor como siempre */
export function keepCaretInView(view: EditorView, toolbar: HTMLElement | null): boolean {
  if (hasOwnScroller(view.dom)) return false;
  const caret = () => view.coordsAtPos(view.state.selection.head);
  const delta = scrollToFit(caret(), visibleBand(toolbar));
  if (delta === 0) return true;
  window.scrollBy({ top: delta, behavior: 'instant' });
  // Al final de la página ya no hay a dónde bajar. Ahí el navegador recorre lo que se ve por encima del teclado
  const left = caret();
  if (left.bottom > visibleBand(toolbar).bottom) {
    const { node } = view.domAtPos(view.state.selection.head);
    const line = node instanceof HTMLElement ? node : node.parentElement;
    if (line && 'scrollIntoView' in line) line.scrollIntoView({ block: 'nearest' });
  }
  return true;
}
