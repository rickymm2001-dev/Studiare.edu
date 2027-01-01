// Traer una nota a la vista sin mover lo demás. Solo corre lo que se recorre de verdad, el panel en computadora o la página
// en el teléfono. scrollIntoView no sirve aquí, porque también movería la página cuando el panel ya se corrió solo

/** Lo que tapa por arriba y por abajo. En computadora el renglón de las vistas, y siempre el campo para escribir */
export interface NoteEdges {
  head: HTMLElement | null;
  foot: HTMLElement | null;
}

/** El contenedor con su propio desplazamiento, o null si corre la página */
export function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/** Cuánto hay que correr para que la nota quepa entre las dos orillas. Si no cabe entera se ve desde su principio */
export function scrollDelta(
  note: { top: number; bottom: number },
  band: { top: number; bottom: number },
  gap = 8,
): number {
  const top = band.top + gap;
  const bottom = band.bottom - gap;
  if (note.top < top) return note.top - top;
  if (note.bottom > bottom) return Math.min(note.bottom - bottom, note.top - top);
  return 0;
}

const reducedMotion = () =>
  document.documentElement.dataset.motion === 'off' ||
  (typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function bringNoteIntoView(note: HTMLElement, edges: NoteEdges): void {
  const place = note.getBoundingClientRect();
  // Con la clase escondida, o sin maqueta como en las pruebas, no hay a dónde ir
  if (place.height === 0) return;
  const scroller = scrollerOf(note);
  // En el teléfono el video va fijo arriba y tapa lo que pasa por debajo
  const above = scroller ? edges.head : document.querySelector('[data-lesson-video]');
  const limits = scroller
    ? scroller.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight };
  const band = {
    top: Math.max(limits.top, above?.getBoundingClientRect().bottom ?? 0),
    bottom: Math.min(limits.bottom, edges.foot?.getBoundingClientRect().top ?? Infinity),
  };
  const delta = scrollDelta(place, band);
  if (delta === 0) return;
  const target = scroller ?? window;
  // jsdom no lo trae en los elementos
  if (typeof target.scrollBy !== 'function') return;
  target.scrollBy({ top: delta, behavior: reducedMotion() ? 'auto' : 'smooth' });
}
