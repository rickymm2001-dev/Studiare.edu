// Un solo formateador. toLocaleString prepara uno en cada llamada y se nota donde se repite con cada tarjeta
const thousands = new Intl.NumberFormat('es-MX');

/** Una cantidad con separador de miles de México */
export const formatCount = (n: number) => thousands.format(n);

/** Una cantidad con su unidad en singular o plural, con separador de miles de México */
export const plural = (n: number, one: string, many: string) =>
  `${formatCount(n)} ${n === 1 ? one : many}`;
