// Cómo se ven las tablas de los paneles de administración, como en las láminas de Ricardo. Encabezado gris, una línea marina
// arriba y abajo, renglones compactos en la computadora y más altos en el teléfono, donde se tocan con el dedo
export const tableStyle = {
  /** Ancha en pantallas chicas, se recorre por dentro sin mover la página */
  wrap: 'overflow-x-auto',
  table: 'w-full border-y border-primary text-left text-sm',
  head: 'border-b border-primary bg-panel text-fg-muted',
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
