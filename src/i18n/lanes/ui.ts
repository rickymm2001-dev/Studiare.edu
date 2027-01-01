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
    /** Con muchos puntos, como un año por día */
    longHint:
      'Con las flechas del teclado recorres cada punto, y con AvPág y RePág avanzas de varios en varios.',
    /** Al final del nombre de la tabla para lector de pantalla, cuando no lleva todos los puntos */
    changesOnly: 'Solo salen los momentos en que cambia',
    noValue: 'Sin dato',
    ranges: 'Periodo de la gráfica',
    /** Lo que sigue al texto del botón en su nombre, por ejemplo 1D, últimas 24 horas */
    rangeNames: {
      // La base cuenta las últimas 24 horas, no el día de hoy
      '1D': 'últimas 24 horas',
      '5D': 'últimos 5 días',
      '1M': 'último mes',
      '6M': 'últimos 6 meses',
      YTD: 'desde el 1 de enero',
      '1A': 'último año',
      '5A': 'últimos 5 años',
      MAX: 'desde el principio',
    },
    rose: (amount: string) => `Subió ${amount} en el periodo`,
    fell: (amount: string) => `Bajó ${amount} en el periodo`,
    same: 'Sin cambio en el periodo',
  },
} as const;
