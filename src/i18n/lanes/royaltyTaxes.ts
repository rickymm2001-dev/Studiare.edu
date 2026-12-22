// Textos de la regalía sin IVA. El reporte del mes en Ventas del administrador, su archivo para el contador, las tasas y
// las columnas nuevas de Mis ventas del instructor. Ninguna tasa vive aquí, llegan del servidor
const list = new Intl.ListFormat('es-MX', { style: 'long', type: 'conjunction' });
const pct = (value: number) => `${value.toLocaleString('es-MX', { maximumFractionDigits: 4 })} %`;

/** Los pasos de la cuenta, en el orden en que se restan */
const steps = {
  orders: 'Compras',
  gross: 'Cobrado con IVA',
  iva: 'IVA',
  netOfIva: 'Base sin IVA',
  refunded: 'Devoluciones sin IVA',
  commission: 'Comisión de promotor',
  royaltyBase: 'Base de regalía',
  royalty: 'Regalía',
  balance: 'Le toca al instructor',
  isrWithholding: 'Retención de ISR',
  ivaWithholding: 'Retención de IVA',
} as const;

export const royaltyTaxesText = {
  steps,
  report: {
    title: 'Regalías del mes',
    description:
      'De lo cobrado a lo que le toca a cada instructor, paso por paso. Es un reporte. El pago se hace por transferencia, fuera de la app.',
    month: 'Mes del reporte',
    instructor: 'Instructor',
    courses: 'Cursos',
    unassigned: 'Sin instructor asignado',
    noName: 'Instructor sin nombre',
    total: 'Total',
    empty: 'No hay ventas de cursos en este mes.',
    unavailable:
      'El reporte llega con la próxima actualización del servidor. En cuanto esté, aparece aquí solo.',
    how: (iva: number) =>
      iva === 0
        ? 'La tasa de IVA está en 0, así que no se separa nada y la regalía se calcula sobre todo lo cobrado.'
        : `Lo cobrado ya trae ${pct(iva)} de IVA y se separa antes de calcular la regalía. Solo cuenta el dinero que entró, sin créditos ni descuentos.`,
    notConfigured:
      'No encontramos la tasa de IVA guardada, así que este reporte no separa el IVA. Guárdala abajo antes de usarlo.',
    withholdingNote:
      'Las retenciones de ISR y de IVA las define el contador. Aquí solo informan y no cambian lo que le toca al instructor.',
    unassignedMoney: (amount: string) =>
      `Del total, ${amount} son de cursos sin instructor asignado. No generan regalía y no se le pagan a nadie. Se quedan en la plataforma.`,
    unassignedCourses: (titles: readonly string[]) =>
      `Hoy no tienen instructor asignado ${list.format(titles)}.`,
    csv: 'Descargar CSV',
    csvDone: 'El archivo del mes quedó en tus descargas.',
    csvFile: (month: string) => `regalias-${month.slice(0, 7)}.csv`,
    csvHeaders: {
      month: 'Mes',
      ivaPct: 'Tasa de IVA en %',
      isrPct: 'Tasa de retención de ISR en %',
      ivaWithholdingPct: 'Tasa de retención de IVA en %',
    },
  },
  taxes: {
    title: 'Tasas del reporte',
    hint: 'Cada una va de 0 a 50, con hasta cuatro decimales. Con el IVA en 0 la regalía vuelve a calcularse sobre todo lo cobrado.',
    iva: 'IVA que ya trae el precio, en %',
    isrWithholding: 'Retención de ISR, en %',
    ivaWithholding: 'Retención de IVA, en %',
    save: 'Guardar tasas',
    saving: 'Guardando…',
    invalid: 'Escribe un número de 0 a 50, con hasta cuatro decimales.',
    confirmTitle: '¿Cambiar las tasas del reporte?',
    confirmBody:
      'La tasa de IVA vale para todos los meses, también los que ya pasaron. Cambia la regalía y lo que ve cada instructor en Mis ventas.',
    confirm: 'Sí, cambiar',
    saved: 'Las tasas quedaron guardadas.',
    same: 'Ya estaban guardadas esas tasas.',
  },
  instructor: {
    balance: 'Te toca',
    note: 'Te toca es lo cobrado sin IVA, menos las devoluciones y contracargos, las comisiones de promotores y la regalía de la plataforma. Solo cuenta el dinero que entró, sin créditos. Es la misma cuenta que ve el administrador. Los pagos se acuerdan con él.',
    withholding:
      'Si hay retenciones de impuestos, las define el contador y se ven al hacer el pago. No están restadas aquí.',
  },
} as const;
