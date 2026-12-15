/** Cuántos registros por página se pueden pedir */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const FIRST_SIZE = PAGE_SIZES[0];

// Los números de página que se muestran. Los cuatro primeros y el último, o los de junto a la página actual. null es el hueco
export function pageList(page: number, pages: number): (number | null)[] {
  if (pages <= 6) return Array.from({ length: pages }, (_, index) => index);
  const last = pages - 1;
  if (page <= 2) return [0, 1, 2, 3, null, last];
  if (page >= last - 2) return [0, null, last - 3, last - 2, last - 1, last];
  return [0, null, page - 1, page, page + 1, null, last];
}
