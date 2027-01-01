// Las medidas que comparten la ficha de un curso y el registro de un curso próximo dentro de la tienda

/**
 * El centro y la columna del carrito, que se angosta en una ventana chica. En el teléfono, una sola columna. Entre xl y 2xl
 * (el corte va en rem porque Tailwind no ordena px contra rem y xl lo pisaría)
 * cabe justo para que el centro pase de 28rem, el ancho desde el que el temario pone el precio en el mismo renglón
 */
export const courseColumns =
  'grid min-w-0 gap-y-6 lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-start lg:gap-x-4 xl:grid-cols-[minmax(0,1fr)_15rem] min-[83.75rem]:grid-cols-[minmax(0,1fr)_17rem]';

/** La tarjeta del centro, con la cabecera de color pegada a sus orillas */
export const coursePanel =
  'min-w-0 overflow-hidden rounded-lg border border-line bg-surface @container';
