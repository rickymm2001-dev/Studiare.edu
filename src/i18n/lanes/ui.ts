// Textos que traen puestos los componentes compartidos de src/ui. Solo lo que dice lo mismo en todas las pantallas. Lo
// demás lo pasa cada pantalla con su propio texto
export const uiText = {
  toast: {
    /** Va antes de cada aviso para el lector de pantalla */
    label: 'Aviso',
    /** El nombre de la zona de avisos. Radix pone la tecla en {hotkey} */
    region: 'Avisos, {hotkey}',
    close: 'Cerrar aviso',
  },
  drop: {
    someSkipped: 'Uno o más archivos no son del tipo que se pide y no se agregaron.',
    onlyOne: 'Suelta un solo archivo del tipo que se pide.',
  },
  chart: {
    hint: 'Con las flechas del teclado recorres cada punto.',
    noValue: 'Sin dato',
    ranges: 'Periodo de la gráfica',
    /** Lo que lee el lector de pantalla en cada botón de periodo */
    rangeNames: {
      '1D': 'Hoy',
      '5D': 'Últimos 5 días',
      '1M': 'Último mes',
      '6M': 'Últimos 6 meses',
      YTD: 'Desde el 1 de enero',
      '1A': 'Último año',
      '5A': 'Últimos 5 años',
      MAX: 'Desde el principio',
    },
    rose: (amount: string) => `Subió ${amount} en el periodo`,
    fell: (amount: string) => `Bajó ${amount} en el periodo`,
    same: 'Sin cambio en el periodo',
  },
} as const;
