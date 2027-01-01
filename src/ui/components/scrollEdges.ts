// Una barra de pestañas o de filtros que no cabe se recorre de lado. Aquí se marca de qué lado falta algo, para que esa
// orilla se desvanezca y se note que hay más. Es una máscara y no un color encima, así sirve en claro y en oscuro
export const edgeFade =
  'data-more-before:mask-l-from-[calc(100%-1.5rem)] data-more-after:mask-r-from-[calc(100%-1.5rem)]';

/** Marca los dos lados y los vuelve a revisar al recorrer la barra o al cambiar de tamaño. Devuelve cómo dejar de hacerlo */
export function watchEdges(bar: HTMLElement): () => void {
  const mark = () => {
    bar.toggleAttribute('data-more-before', bar.scrollLeft > 1);
    bar.toggleAttribute('data-more-after', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1);
  };
  mark();
  bar.addEventListener('scroll', mark, { passive: true });
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
  observer?.observe(bar);
  for (const item of bar.children) observer?.observe(item);
  return () => {
    bar.removeEventListener('scroll', mark);
    observer?.disconnect();
  };
}

/** Deja el elemento entero a la vista. Solo recorre la barra, nunca la página. La barra va en relative */
export function revealIn(bar: HTMLElement, item: HTMLElement): void {
  // El aire de cada lado sale de scroll-padding, para que lo elegido no quede bajo el desvanecido
  const style = getComputedStyle(bar);
  const before = parseFloat(style.scrollPaddingLeft) || 4;
  const after = parseFloat(style.scrollPaddingRight) || 4;
  const end = item.offsetLeft + item.offsetWidth;
  if (item.offsetLeft - before < bar.scrollLeft) bar.scrollLeft = item.offsetLeft - before;
  else if (end + after > bar.scrollLeft + bar.clientWidth) {
    bar.scrollLeft = end - bar.clientWidth + after;
  }
}
