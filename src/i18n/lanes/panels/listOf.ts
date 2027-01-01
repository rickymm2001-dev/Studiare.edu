/** Clase 1, Clase 2 y Clase 3 */
export const listOf = (items: readonly string[]): string =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1] ?? ''}`;
