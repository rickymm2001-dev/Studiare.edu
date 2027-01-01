// Cómo se ven las tablas de los paneles de administración, sin líneas marinas desde el rediseño de interiores. Encabezado
// gris, líneas finas, renglones compactos en la computadora y más altos en el teléfono, donde se tocan con el dedo
export const tableStyle = {
  /**
   * Ancha en pantallas chicas, se recorre por dentro sin mover la página. Con relative retiene también los textos para el
   * lector de pantalla, que van sueltos y sin eso ensanchan la página entera
   */
  wrap: 'relative overflow-x-auto',
  table: 'w-full border-y border-line text-left text-sm',
  head: 'border-b border-line bg-muted text-fg-muted',
  th: 'px-2 py-3 font-semibold whitespace-nowrap',
  body: 'divide-y divide-line',
  td: 'px-2 py-2 align-middle',
} as const;

/** El texto de un estado, sin píldora. El color acompaña a la palabra y nunca va solo */
export const statusTone = {
  ok: 'font-semibold text-success',
  off: 'font-semibold text-fg-muted',
  warn: 'font-semibold text-warning',
  bad: 'font-bold text-danger',
} as const;
